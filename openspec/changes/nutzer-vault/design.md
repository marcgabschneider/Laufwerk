# Design

## Context

- Alle Dateizugriffe laufen über `web/lib/store.ts`. Es gibt einen globalen Datenordner (`DATA_DIR`), JSON-Dokumente (`getDoc`/`setDoc` für `profile`, `plan`, `checkins`, `chat`, `garmin`, `vorlage`, `acts-<Jahr>`) und interne Dateien (`readJson`/`writeJson`, `dataPath`) für Garmin-Sync-Status, Logs, Embeddings und Importe.
- Die UI (`frontend/app.js`) lädt und speichert ganze Dokumente über `/api/doc?path=data/users/local/<name>`. Die Nutzer-ID ist fest `local`.
- `web/lib/knowledge.ts` erzeugt aus den JSON-Daten Markdown unter `knowledge/`; `rag.ts` liest diese Dateien für Coach und Planer.
- `web/proxy.ts` lässt nur `localhost` zu und blockt Anfragen fremder Websites. `web/app/route.ts` liefert die UI unter `/`.
- Garmin läuft über ein einziges Konto (Token in `~/garmin-mcp`). Detailkurven einer Aktivität werden live geholt, nicht gespeichert.
- Die Engine hat bereits einen ZIP-Schreiber (`E.zip`).
- Erwartete Last: einige bis wenige Dutzend Nutzer, ein Server-Prozess.

## Goals / Non-Goals

**Goals:**
- Die UI und ihr Dokument-Protokoll (`/api/doc`) bleiben gleich. Nur die Speicherschicht wechselt von JSON zu Notizen.
- Der Nutzerkontext wird an genau einer Stelle gesetzt; die übrigen Module bleiben unverändert und greifen automatisch auf den richtigen Vault zu.
- Keine Datenbank-Software. Konten und Sitzungen liegen als Dateien im Datenordner.

**Non-Goals:**
- Kein Obsidian-Plugin und keine Synchronisierung für Nutzer.
- Kein gleichzeitiges Bearbeiten derselben Notiz durch App und Obsidian mit Zusammenführen. Es gilt: Wer zuletzt schreibt, gewinnt.
- Keine Mehrprozess- oder Mehrserver-Fähigkeit.
- Kein Passwort-Zurücksetzen per E-Mail. Der Betreiber erzeugt bei Bedarf eine neue Einladung.

## Decisions

### 1. Nutzerkontext über AsyncLocalStorage in `store.ts`

`store.ts` hält den aktuellen Nutzer in einem `AsyncLocalStorage`. Ein Helfer `withUser(req, handler)` prüft die Sitzung, setzt den Nutzer und führt den Route-Handler darin aus. `dataPath()`, `readJson`/`writeJson` und `getDoc`/`setDoc` lösen relativ zum Vault dieses Nutzers auf. Jede Route unter `/api` (außer Login und Einladung) ist damit umschlossen. Fehlt der Kontext, wirft `store.ts` einen Fehler, statt auf einen Standardordner zurückzufallen. So kann kein Zugriff versehentlich im falschen Vault landen.
*Alternative:* die Nutzer-ID durch alle Funktionen reichen. Verworfen: Das betrifft jede Funktion in `activities`, `garmin`, `knowledge`, `rag` und `template`, und eine vergessene Stelle wäre ein Datenleck.

### 2. Ordner im Datenordner

```
data/
  konten.json              Konten: id, E-Mail, Passwort-Hash, Rolle, angelegt
  .auth/sitzungen.json     Sitzungen (Hash des Tokens, Nutzer, Ablauf)
  .auth/einladungen.json   Einladungen (Hash des Tokens, E-Mail, Ablauf, benutzt)
  shared/vorlagen-cache/   Katalog-Vorlagen (für alle Nutzer gleich)
  prompts/                 optionale Prompt-Anpassungen des Betreibers
  sicherung-<Datum>/       Altdaten nach der Übernahme
  users/<id>/              Vault eines Nutzers (lokal: users/local/)
```

### 3. Vault-Struktur

```
Konto.md                     erzeugt: E-Mail, Rolle, angelegt, letzte Anmeldung (kein Passwort) → [[Profil]]
Profil.md                    Daten: Profil, Bestleistungen, Historie-Einträge → [[Leistung]], [[Belastung]], [[Historie]], [[Plan]]
Leistung.md                  Daten: Garmin-Werte; Text: VO₂max, Schwellen, Max/Ruhe-HF, Pace- und HF-Zonen, Prognosen, Bestleistungen mit Links (berechnet)
Plan.md                      Daten: Ziel, Renntempo, Phasen, Vorlage       → [[Vorlage]], Wochen
Plan/W01 2026-12-01.md       Daten: Woche mit Einheiten                    → [[Plan]], [[2026-W49]]
Vorlage.md                   Daten: gewählte Vorlage (Quelle, URL, Abrufdatum, Wochen)
Check-ins/2026-12-06.md      Daten: ein Check-in                           → [[2026-W49]]
Coach/2026-12-06 Titel.md    Daten: ein Gespräch (Callouts je Nachricht)
Training/2026/2026-12-06 Lauf 10,0 km.md   Daten: eine Aktivität           → [[2026-W49]]
Training/Wochen/2026-W49.md  erzeugt: Frontmatter km, Zeit, Läufe, Belastung, CTL/ATL/TSB am Wochenende; Text: Aktivitäten, Soll/Ist → Planwoche, Check-ins
Wettkämpfe/2026-03-15 Halbmarathon.md   erzeugt: Distanz, Zeit, Pace, Puls, Form davor → Aktivität
Belastung.md                 erzeugt: CTL/ATL/TSB, Akut:chronisch, km 7 T. / Ø 4 / Ø 12 Wo., Intensitätsverteilung, letzte 7 Tage
Historie.md                  erzeugt: Umfang je Monat und Jahr, Verlauf CTL und VO₂max, Wettkämpfe, frühere Pläne, Pausen
.laufwerk/                   intern: Garmin-Sync-Status, Importe, KI-Logs, Embeddings, Lese-Cache
```

- **Daten-Notizen:** Das Frontmatter ist die Quelle der Wahrheit. Der Text darunter wird beim Schreiben aus dem Frontmatter erzeugt. Nur ein Abschnitt `## Notizen` am Ende bleibt erhalten.
- **Erzeugte Notizen** tragen `erzeugt: true` und werden bei jeder Datenänderung neu geschrieben (heute `rebuildKnowledge`). Ihre Kennzahlen stehen im Frontmatter, damit sie sich in Obsidian abfragen lassen (z. B. mit Dataview).
- **Konto.md** schreibt Laufwerk aus `konten.json` neu, bei jeder Anmeldung und wenn ein Konto angelegt wird. Das Passwort und sein Hash kommen nie in den Vault.
- **VO₂max-Verlauf:** Jeder Garmin-Abruf hängt den aktuellen Wert mit Datum an eine Liste `vo2max_verlauf` im Frontmatter von `Leistung.md` an. Daraus entsteht der langfristige Verlauf in der Historie.
- **Verschachtelte Werte** (Einheiten einer Woche, Wochen der Vorlage, Bestleistungen) stehen als YAML-Listen im Frontmatter. Obsidian zeigt sie im Quelltext-Modus bearbeitbar an.
- **Coach-Gespräche** stehen als Callouts im Text (`> [!question] Du · 20:14`, `> [!note] Coach · 20:15`) und werden daraus zurückgelesen. Eine eigene Frontmatter-Kopie gibt es nicht.
- **Wikilinks** stehen nur im erzeugten Text und in Frontmatter-Feldern wie `woche: "[[2026-W49]]"`. Der Dateiname der Woche ist eindeutig, damit `[[2026-W49]]` ohne Pfad auflöst.

*Alternative:* Tabellen im Text als Quelle. Verworfen: Ein Parser für frei bearbeitete Tabellen ist fehleranfällig. Frontmatter ist strukturiert, und Obsidian prüft es beim Bearbeiten.

### 4. Dokumente ↔ Notizen in `store.ts`

`getDoc`/`setDoc` behalten Namen und Form der Dokumente. Ein Abbild je Dokument übersetzt in beide Richtungen: `plan` ↔ `Plan.md` + `Plan/*.md`, `checkins` ↔ `Check-ins/*.md`, `acts-<Jahr>` ↔ `Training/<Jahr>/*.md` usw.

- **Schreiben:** Es werden nur geänderte Notizen geschrieben, und zwar atomar (temporäre Datei, dann umbenennen). Notizen, die im Dokument fehlen, werden gelöscht, etwa Wochen eines verworfenen Plans.
- **Lesen:** Ein Lese-Cache im Speicher hält je Datei Änderungszeit und gelesenen Inhalt. Bei tausenden Aktivitäten kostet ein Aufruf so nur `stat`-Aufrufe.
- **Ungültiges Frontmatter:** Die Notiz wird übersprungen und im Server-Log gemeldet. Beim Schreiben bleibt sie unberührt.
- **Aktivitäts-Notizen** bekommen als Schlüssel die Garmin-ID oder Startzeit, damit Umbenennen in Obsidian sie nicht doppelt.

### 5. YAML-Abhängigkeit

Neue Abhängigkeit `yaml` (eemeli/yaml) zum Lesen und Schreiben des Frontmatters. YAML von Hand zu parsen ist für frei bearbeitete Dateien zu riskant. Das Paket hat keine eigenen Abhängigkeiten.
*Alternative:* nur JSON im Frontmatter. Verworfen: Obsidian schreibt beim Bearbeiten von Properties Block-YAML.

### 6. Konten, Passwörter, Sitzungen

- **Passwörter:** Hash mit `crypto.scrypt` und Salt pro Konto, Vergleich mit `timingSafeEqual`.
- **Sitzung:** ein zufälliges Token (32 Byte) im Cookie `lw_session` mit `HttpOnly`, `SameSite=Lax`, bei HTTPS `Secure`, gültig 30 Tage. Gespeichert wird nur der SHA-256-Hash des Tokens. Abmelden löscht die Sitzung.
- **Einladung:** Das Skript `web/scripts/nutzer.mjs einladen <E-Mail>` gibt einen Link mit Token aus (gespeichert wird der Hash; 7 Tage gültig, einmalig). Die Seite `/einladung` setzt das Passwort und legt Konto und Vault an.
- **Betreiber:** Das erste Konto bekommt die Rolle `betreiber` und übernimmt den vorhandenen lokalen Vault `users/local/`.
- **Fehlversuche:** Ein Zähler im Speicher je E-Mail und je IP (5 in 15 Minuten). Er geht bei einem Neustart verloren, das reicht für die erwartete Last.

*Alternative:* signierte Cookies ohne Speicher. Verworfen: Abmelden ließe sich nicht serverseitig erzwingen.

### 7. Zugang und Hostnamen

- **Lokaler Betrieb:** Ohne `konten.json` (bzw. ohne Konto darin) läuft Laufwerk im lokalen Modus. `proxy.ts` prüft wie bisher `localhost`, `withUser` setzt den Nutzer `local`.
- **Gehosteter Betrieb:**
  - Erlaubte Hostnamen kommen aus `LAUFWERK_HOSTS`. Der Schutz über `sec-fetch-site` bleibt.
  - `/` zeigt ohne Sitzung die Login-Seite, eine kleine statische HTML-Seite aus `web/app/route.ts`.
  - `/api/*` antwortet ohne Sitzung mit 401. Ausgenommen sind `/api/auth/login` und `/api/auth/einladung`.
- **Garmin:** Die Routen unter `/api/garmin` antworten bei Nutzern ohne Rolle `betreiber` mit 403. `/api/me` meldet dann `available.garmin: false`, und die UI blendet Garmin aus.

### 8. Wissensbasis wird zum Vault

- **`knowledge.ts`:** Statt Dateien unter `knowledge/` schreibt es die erzeugten Notizen und die berechneten Textteile der Daten-Notizen (Leistung, Plan, Vorlage).
- **`rag.ts`:** Liest alle Notizen des Vaults außer `.laufwerk/` und `Coach/`. Die eigenen Gespräche sollen den Kontext nicht aufblähen.
- **Feste Abschnitte:** Die angehefteten Abschnitte zeigen auf die neuen Notiznamen: `Leistung.md`, `Belastung.md`, der neueste Check-in, `Plan.md` und `Vorlage.md`.

### 9. Kein ZIP-Export

Der Vault ist nur für den Betreiber sichtbar. Der frühere Export `GET /api/vault.zip` und `/api/knowledge` sind entfernt.

## Risks / Trade-offs

- [App und Obsidian schreiben gleichzeitig dieselbe Notiz] → Die App liest vor jedem Schreiben neu (Änderungszeit), und jeder Schreibvorgang ist atomar. Ein Restrisiko „wer zuletzt schreibt, gewinnt“ bleibt und ist dokumentiert.
- [Bearbeitung in Obsidian macht Frontmatter ungültig] → Die Notiz wird übersprungen und gemeldet, nicht überschrieben (Spec „Bearbeiten von Hand“).
- [Viele kleine Dateien machen das Lesen langsam] → Lese-Cache mit Änderungszeit. Erzeugte Notizen werden nur bei Datenänderung neu geschrieben.
- [Ein Fehler im Nutzerkontext gibt fremde Daten preis] → `store.ts` wirft ohne Kontext. Ein Test ruft alle Routen mit zwei Nutzern auf und prüft die Trennung.
- [Alle Nutzer teilen die KI-Einstellung des Servers; beim Claude-Abo läuft alles über das Abo des Betreibers] → Bewusst verschoben auf den Change „KI pro Nutzer“, in README und AI_GUIDE genannt.
- [Passwort vergessen] → Der Betreiber erzeugt eine neue Einladung für dieselbe E-Mail. Sie setzt das Passwort neu und behält den Vault.
- [Fehlversuch-Zähler nur im Speicher] → Er geht beim Neustart verloren. Bei einem Prozess und der erwarteten Last ist das akzeptabel.

## Migration Plan

1. **Beim Start:** Gibt es alte Dateien (`profile.json`, `plan.json`, `checkins.json`, `chat.json`, `vorlage.json`, `garmin-metrics.json`, `activities/`, `sync/`, `imports/`, `logs/`) direkt im Datenordner und noch keinen `users/local/`, schreibt Laufwerk sie über `setDoc` als Notizen in `users/local/`. Interne Dateien kommen nach `users/local/.laufwerk/`.
2. **Prüfung und Sicherung:** Danach liest Laufwerk alle Dokumente aus dem Vault zurück und vergleicht sie mit den Altdaten. Nur wenn sie gleich sind, verschiebt es die Altdateien nach `sicherung-<Datum>/` und löscht `knowledge/` und `index/`. Bei einer Abweichung bricht es ab und lässt die Altdaten liegen.
3. **Gehostet:** Das erste Konto übernimmt `users/local/` (Umbenennen in `users/<id>/`).
4. **Rückbau:** Die Altdateien aus `sicherung-<Datum>/` zurückkopieren und die alte Version starten. Der Vault bleibt als Kopie erhalten.

## Open Questions

- Ob die Wochen-Notizen später zusätzlich als Obsidian-Wochennotizen (Periodic Notes) formatiert werden sollen, kann nach der Umsetzung entschieden werden.

## Nachtrag: Anmeldung und Garmin pro Nutzer

> Überholt (22.12.2026): Laufwerk ist eine App für eine Person ohne Anmeldung. Konten, Einladungen, Sitzungen und gehosteter Betrieb sind entfernt, siehe `specs/nutzer-konten/spec.md`.

> Überholt (Dezember 2026): Die Garmin-Anmeldung über garmin-mcp ist durch Intervals.icu mit persönlichem API-Schlüssel ersetzt, siehe Änderung `intervals-icu-datenquelle`.

- **Login immer, Registrierung offen:** Ohne Sitzung zeigt `/` nur die Anmeldeseite (Anmelden / Neu registrieren), alle `/api/*` antworten mit 401. Das erste Konto wird Betreiber und übernimmt `users/local/` (die Altdaten-Übernahme läuft davor). `LAUFWERK_SIGNUP=invite` schränkt die Registrierung wieder auf Einladungen ein.
- **Garmin:** Garmin bietet für private Apps keine OAuth-Weiterleitung mit „Autorisieren“-Knopf (nur das freigegebene Partnerprogramm). Deshalb nimmt ein Formular Garmin-E-Mail, Passwort und ggf. Zwei-Faktor-Code entgegen und reicht sie einmal an `garmin_bridge.py login` weiter (der Bridge-Prozess bleibt für den Code offen, max. 5 Minuten). Nur das Token bleibt in `users/<id>/.laufwerk/garmin/.tokens`; Datenbank und Daten liegen daneben. Jeder Aufruf der Brücke setzt `GARMIN_DATA_DIR`, `GARMIN_DB_PATH`, `GARMIN_TOKEN_DIR` und leere Zugangsdaten, damit nie die Verbindung des Betreibers geerbt wird. Der Betreiber behält sein bisheriges garmin-mcp-Setup.
- **Risiko:** Die Anmeldung ist inoffiziell; Garmin kann sie sperren oder ändern (Cloudflare-Wartezeiten, Zwei-Faktor). Bei offener Registrierung nutzt jeder Registrierte die KI des Servers.
