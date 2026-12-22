# Laufwerk

Lokales Lauf-Dashboard mit KI-Coach. Aktivitäten kommen über Intervals.icu von Garmin, Coros, Polar, Suunto und anderen Uhren. Läuft auf deinem Rechner; Trainingsdaten laufen über Intervals.icu.

- **Übersicht:** Check-in, heutige Einheit, Wochenumfang, Intensitätsverteilung, Fitness/Ermüdung (CTL/ATL/TSB), Leistung & Prognosen, Pace-Zonen, VO₂max-Schätzung (VDOT)
- **Kalender:** geplante und erledigte Einheiten; Klick auf eine Aktivität zeigt alle Werte, Puls-/Pace-/Höhen-/Leistungskurve, km-Splits und Runden der Uhr. Geplante Einheiten lassen sich hier und im Plan mit der Maus auf andere Tage ziehen
- **Plan:** die KI erstellt den kompletten Trainingsplan aus deinen Daten, Zielen, Zeitfenstern und Wünschen
- **Coach:** Chat rechts neben jeder Ansicht (auf schmalen Bildschirmen über den Knopf „Coach“) mit einem KI-Ausdauercoach, der deine Daten kennt und den Plan direkt anpassen kann. „Woche auswerten“ vergleicht Plan und Gelaufenes und speichert das Fazit; „Mit Coach ändern“ in jeder Einheit öffnet den Chat dazu
- **Synchronisieren:** ein Klick holt neue Aktivitäten und legt die nächsten 14 Tage als Workouts in deinen Intervals.icu-Kalender, von dort gehen sie an deine Uhr

> Kein offizielles Produkt von Garmin oder Intervals.icu. Keine medizinische Beratung.

## Wie es funktioniert

```
Uhr (Garmin, Coros, Polar …) ──────► Intervals.icu ──► Laufwerk (lokal, Node.js) ──► Browser
                                            ▲                 │
                                            └── Workouts ─────┤
                                                              └──► KI: Claude- oder ChatGPT-Abo, Claude API, OpenAI API oder lokales Modell
```

Die Anbindung der Uhren übernimmt **[Intervals.icu](https://intervals.icu)** (kostenlos). Jeder Nutzer verbindet dort seine Uhr oder App und trägt seinen persönlichen API-Schlüssel in Laufwerk ein. Laufwerk liest darüber Aktivitäten und Leistungswerte und schreibt den Plan als Workouts in den Intervals.icu-Kalender; Intervals.icu gibt sie an die Uhr weiter.

## Voraussetzungen

- macOS oder Linux
- `git`, `curl`
- ein kostenloses Konto bei [Intervals.icu](https://intervals.icu)
- eine KI, eine der folgenden:
  - **Claude-Abo** über [Claude Code](https://docs.claude.com/en/docs/claude-code) (kein API-Schlüssel nötig)
  - **ChatGPT-Abo** über [Codex](https://github.com/openai/codex) (kein API-Schlüssel nötig)
  - **Claude API** oder **OpenAI API** (API-Schlüssel, Abrechnung pro Nutzung, unabhängig vom Abo)
  - **lokales Modell** über Ollama oder LM Studio
- Node.js ≥ 20 ist optional – das Startskript lädt es sonst automatisch in `.runtime/`

## Installation

### 1. Laufwerk klonen

```bash
git clone https://github.com/marcgabschneider/Laufwerk.git laufwerk
cd laufwerk
```

### 2. Intervals.icu einrichten

1. Konto auf [intervals.icu](https://intervals.icu) anlegen.
2. Einstellungen → Verbindungen: deine Uhr verbinden (Garmin Connect, Coros, Polar, Suunto, Wahoo …). Strava allein reicht nicht: Strava-Aktivitäten gibt Intervals.icu über die API nicht weiter. Für Workouts auf der Uhr „Geplante Trainingseinheiten hochladen“ aktivieren. Ältere Aktivitäten holst du dort mit „Alte Daten herunterladen“.
3. Einstellungen → ganz unten „Developer Settings“ → API-Schlüssel erzeugen. Den Schlüssel trägst du später in Laufwerk ein.

### 3. KI vorbereiten (nur für ein Abo)

```bash
curl -fsSL https://claude.ai/install.sh | bash
claude
```

Einmal in Claude Code anmelden, dann beenden.

Für das ChatGPT-Abo stattdessen Codex installieren und mit ChatGPT anmelden:

```bash
curl -fsSL https://chatgpt.com/codex/install.sh | sh
codex login
```

Laufwerk schaltet in Codex das Ausführen von Befehlen und das Lesen von Dateien ab. Es zählt zum Nutzungslimit des Abos; für Automatisierung empfiehlt OpenAI API-Schlüssel, die Abo-Anbindung ist für die eigene Nutzung auf dem eigenen Rechner gedacht. Für API-Schlüssel oder lokale Modelle ist nichts vorzubereiten – das Startskript fragt danach.

### 4. Starten

```bash
./start.sh
```

oder auf dem Mac Doppelklick auf `Laufwerk starten.command`.

Beim ersten Start: Node.js einrichten (falls nötig), KI auswählen, Pakete installieren, App bauen. Danach öffnet sich http://127.0.0.1:3000.

### 5. Einrichten in der App

1. **Registrieren**, dann **API-Schlüssel** von Intervals.icu eintragen und **Verbinden** – deine Aktivitäten werden geladen.
2. **Nutzerprofil** – Nach dem ersten Verbinden fragt Laufwerk Name, Alter, Größe, Gewicht, Max-HF und Ruhe-HF ab; später änderbar unter Einstellungen.
3. **Plan** – Ziel, Datum, optional Zielzeit oder Modus (Locker/Base/All-in), Lauftage, Zeit pro Wochentag und Wünsche angeben → **Plan erstellen**.
4. **Synchronisieren** – die nächsten 14 Tage landen als Workouts (`LW · …`) im Intervals.icu-Kalender und auf deiner Uhr.

## Mac-App (DMG)

Laufwerk gibt es auch als Mac-App mit eigenem Fenster, ohne Terminal und Browser (macOS 13 oder neuer).

1. **DMG holen:** GitHub → *Actions* → *Mac-App* → letzter Lauf → *Artifacts* → `Laufwerk-Mac`. `arm64` ist für Apple-Prozessoren (M1 und neuer), `x64` für Intel.
2. DMG öffnen, Laufwerk in den Ordner *Programme* ziehen und starten.
3. Beim ersten Start blockiert macOS die App, weil sie nicht bei Apple beglaubigt ist: *Systemeinstellungen → Datenschutz & Sicherheit → Dennoch öffnen*.
4. KI wählen. Für ein Abo muss Claude Code oder Codex installiert und angemeldet sein (siehe oben).

Die Daten liegen in `~/Library/Application Support/Laufwerk/daten`, getrennt von einer Installation mit `start.sh`. KI und Einstellungen änderst du im Menü *KI*.

Selbst bauen (nur auf einem Mac): `npm install` in `web/` und `desktop/`, dann `npm run dmg` in `desktop/`.

## Konfiguration

`web/.env.local` (wird beim ersten Start aus `web/.env.example` erzeugt):

| Variable | Bedeutung |
|---|---|
| `LLM_API_STYLE` | `claude-cli` (Claude-Abo), `codex-cli` (ChatGPT-Abo), `anthropic` (Claude API), `openai` (OpenAI und kompatible Endpunkte) |
| `LLM_MODEL` | Modell, z. B. `sonnet` bei `claude-cli`; bei `codex-cli` leer = Empfehlung von Codex |
| `LLM_BASE_URL`, `LLM_API_KEY` | Endpunkt und Schlüssel für API-Varianten |
| `LAUFWERK_UPLOAD_DAYS` | Tage ab heute, die als Workouts gesendet werden (Standard 14) |
| `LAUFWERK_DATA_DIR` | Datenordner (Standard `web/data`) |

Pläne entstehen ohne Internetsuche aus dem eingebauten Trainingswissen (`web/prompts/trainingsplanung.md` und `distanzen.md`) und deinen Daten. Websuche nutzt nur der Coach im Chat. Das geht mit `claude-cli`, `codex-cli`, `anthropic` (Websuche und Web-Fetch müssen in der Anthropic Console für die Organisation erlaubt sein), OpenAI (`https://api.openai.com/v1`) und Gemini (`https://generativelanguage.googleapis.com/v1beta/openai/`, gleicher Schlüssel; dort kann der Coach den Plan noch nicht selbst ändern). Lokale Modelle und andere Endpunkte haben keine Websuche; der Coach antwortet dann ohne.

Die Prompts für Coach und Planer liegen in `web/prompts/` und können angepasst werden.

## Daten und Datenschutz

- Alle Trainingsdaten, Profil, Plan und Chat liegen lokal in `web/data/users/<id>/` (nicht im Git) als Markdown-Notizen: ein Obsidian-Vault (siehe unten).
- Der Intervals.icu-API-Schlüssel jedes Nutzers liegt im Klartext in `web/data/users/<id>/.laufwerk/intervals.json` (nicht im Git, nie an den Browser). Wer Zugriff auf den Datenordner hat, kann ihn lesen; Trennen in den Einstellungen löscht ihn.
- Aktivitäten und Workouts laufen über die Server von Intervals.icu (Bedingungen: [intervals.icu](https://intervals.icu)).
- Für Coach und Planer werden Zusammenfassungen deiner Trainingsdaten an die gewählte KI geschickt (bei Claude/OpenAI also an deren Server). Mit einem lokalen Modell bleibt alles auf dem Rechner.
- Backup: Ordner `web/data/` kopieren.

### Vault (Obsidian) und mehrere Nutzer

Jeder Nutzer hat einen Vault `web/data/users/<id>/` (lokal ohne Konten: `users/local/`). Du kannst ihn in Obsidian als Vault öffnen: `Profil`, `Leistung`, `Belastung`, `Historie`, `Plan` mit Wochen, `Check-ins/`, `Coach/`, `Rückblicke/`, `Training/` (jede Aktivität, dazu `Wochen/`) und `Wettkämpfe/`, verbunden über Wikilinks (Graph-Ansicht).

- Das Frontmatter ist die Quelle der Wahrheit: Werte dort (z. B. Max-HF in `Profil.md`) kannst du von Hand ändern, Laufwerk übernimmt sie beim nächsten Laden. Eigener Text gehört unter `## Notizen` am Ende einer Notiz, er bleibt erhalten.
- Notizen mit `erzeugt: true` (Belastung, Historie, Wochen, Wettkämpfe, Konto) berechnet Laufwerk neu, Änderungen daran werden überschrieben. Ist das Frontmatter einer Notiz kaputt, wird sie übersprungen, im Server-Log gemeldet und nicht überschrieben.
- Gleichzeitig in der App und in Obsidian dieselbe Notiz zu ändern ist nicht abgesichert: wer zuletzt speichert, gewinnt.
- Alte JSON-Daten übernimmt Laufwerk beim ersten Start in `users/local/` und legt eine Sicherung in `web/data/sicherung-<Datum>/` an.
- Der Vault ist nur für den Betreiber gedacht: Oberfläche und Coach erwähnen ihn nicht, einen Download gibt es nicht.

Anmeldung: Laufwerk verlangt beim Öffnen immer E-Mail und Passwort (mind. 10 Zeichen), auch lokal. Der Browser merkt sich die Anmeldung 30 Tage. Wer sich mit einer neuen E-Mail registriert, startet mit leerem Laufwerk und trägt danach seinen Intervals.icu-API-Schlüssel ein (gespeichert nur auf dem Server, im eigenen Vault). Das erste Konto wird Betreiber und übernimmt deine bisherigen Daten. Nach 5 Fehlversuchen in 15 Minuten ist die Anmeldung 15 Minuten gesperrt.

Gehosteter Betrieb für mehrere Nutzer:

1. Hostnamen freigeben: `LAUFWERK_HOSTS=lauf.example.de` (kommagetrennt), und per HTTPS-Proxy (z. B. Caddy, nginx) mit `X-Forwarded-Proto` ausliefern; dann bekommt das Sitzungs-Cookie `Secure`.
2. Registrierung ist offen. Mit `LAUFWERK_SIGNUP=invite` geht es nur per Einladung: `cd web && LAUFWERK_URL=https://lauf.example.de npm run nutzer -- einladen name@example.de` (Link einmalig, 7 Tage gültig; braucht die Entwicklungsabhängigkeit `tsx`). Eine Einladung für eine bekannte E-Mail setzt das Passwort neu, der Vault bleibt.

Einschränkungen: Laufwerk nutzt persönliche API-Schlüssel; für eine öffentlich gehostete App mit vielen Nutzern verlangt Intervals.icu eigentlich OAuth. Strava-Aktivitäten gibt Intervals.icu über die API nicht heraus. Der Entwickler von Intervals.icu hat angekündigt, dass der API-Zugriff auf Garmin-Daten eingeschränkt werden könnte; dann bleibt der Datei-Import. Alle Nutzer verwenden die KI-Einstellung des Servers, bei `claude-cli` also das Abo des Betreibers. Bei offener Registrierung kann sich jeder, der die Adresse kennt, registrieren und diese KI nutzen.

## Projektstruktur

```
start.sh                  Installation und Start
frontend/                 Oberfläche (app.html, app.js) – wird zu einer Seite gebaut
engine/runengine.js       Trainingslogik: Zonen, Belastung, Prognosen, Workout-Notation, FIT-Export
web/                      Next.js-Server
  app/api/                Schnittstellen (Daten, KI, Datenquelle, Import)
  lib/                    Speicher, KI-Anbindung, Wissensbasis, Intervals.icu-Anbindung
  prompts/                System-Prompts für Coach und Planer
desktop/                  Mac-App (Electron) um den Server
```

## Entwicklung

```bash
cd web
npm install
npm run dev     # http://127.0.0.1:3000
npm test        # Engine- und Server-Tests
```

## Für KI-Assistenten

[AI_GUIDE.md](AI_GUIDE.md) erklärt das Projekt so, dass Claude, ChatGPT & Co. dir bei Installation, Fehlersuche und Anpassungen helfen können. Einfach die Datei (oder den Repo-Link) deiner KI geben.

## Danke

- [Intervals.icu](https://intervals.icu) für die Anbindung der Uhren und die offene API
- [Garmin FIT SDK](https://developer.garmin.com/fit/) zum Testen des Workout-Exports

## Lizenz

[MIT](LICENSE)
