# Proposal

> Überholt (22.12.2026): Laufwerk ist eine App für eine Person ohne Anmeldung. Konten, Einladungen, Sitzungen und gehosteter Betrieb sind entfernt, siehe `specs/nutzer-konten/spec.md`.

## Why

Laufwerk läuft heute nur für eine Person auf dem eigenen Rechner: Alle Daten liegen als JSON in einem Ordner, der Server nimmt nur Anfragen von `localhost` an, und es gibt keinen Login. Damit mehrere Nutzer ein zentral gehostetes Laufwerk nutzen können, braucht jeder Nutzer einen eigenen, getrennten Datenbestand. Dieser Bestand soll ein Obsidian-Vault aus verlinkten Markdown-Notizen sein: nachvollziehbar, von Hand bearbeitbar und für die KI direkt lesbar.

## What Changes

- Jeder Nutzer bekommt einen eigenen Vault (`users/<id>/`): einen Ordner mit Markdown-Notizen, den man als Obsidian-Vault öffnen kann.
- **BREAKING:** Die Markdown-Notizen werden die Datenbank. Profil, Leistungswerte, Plan mit Wochen, Check-ins, Vorlage, Coach-Gespräche und jede Aktivität sind Notizen mit Frontmatter. Die JSON-Dateien `profile.json`, `plan.json`, `checkins.json`, `chat.json`, `vorlage.json`, `garmin-metrics.json` und `activities/*.json` entfallen.
- Aktivitäts-Notizen enthalten die Kennwerte (Datum, Sport, Strecke, Zeit, Puls, Belastung). Detailkurven (Puls, Pace, Höhe, Runden) speichert Laufwerk wie bisher nicht; sie kommen beim Öffnen weiter live von Garmin.
- Im Vault steht das vollständige Athletenbild, so wie es die App kennt:
  - Konto (ohne Passwort)
  - Profil
  - Leistung: VO₂max, Schwellen, Pace- und HF-Zonen, Prognosen, Bestleistungen
  - kurzfristige Belastung: CTL, ATL, TSB, letzte 7 Tage
  - langfristige Historie: Umfang je Monat und Jahr, Verlauf von Fitness und VO₂max, frühere Pläne
  - je Wettkampf eine Notiz
  - je Trainingswoche eine Notiz mit Kennzahlen im Frontmatter
- Notizen sind über Wikilinks verbunden (Aktivität → Woche → Plan → Vorlage, Wettkampf → Aktivität, Konto → Profil → Leistung). Daraus entsteht in Obsidian ein Graph.
- In Obsidian geänderte Werte (Frontmatter) übernimmt Laufwerk beim nächsten Lesen. Abgeleitete Notizen (Belastung, Historie, Wochenübersichten) erzeugt Laufwerk neu.
- Die bisherige Wissensbasis `knowledge/` entfällt: Coach und Planer lesen direkt aus dem Vault des Nutzers.
- Login mit E-Mail und Passwort. Neue Nutzer gibt es nur per Einladung durch den Betreiber, keine offene Registrierung.
- **BREAKING:** Der Server lässt im gehosteten Betrieb Anfragen über den eingestellten Hostnamen zu, nicht mehr nur über `localhost`. Der Schutz vor fremden Websites bleibt.
- Ohne angelegte Konten läuft Laufwerk wie bisher als lokale Einzelnutzer-App ohne Login.
- Beim ersten Start übernimmt Laufwerk die vorhandenen JSON-Daten in den Vault des ersten Nutzers.
- Der Vault läuft im Hintergrund: keine Erwähnung in Oberfläche und Coach, kein Download. Bearbeiten in Obsidian kann vorerst nur der Betreiber direkt auf dem Server bzw. über seine eigene Synchronisierung.
- Nicht in diesem Change: Garmin für mehrere Nutzer (Garmin bleibt am Konto des Betreibers, andere Nutzer importieren Dateien), KI-Zugang und -Kosten pro Nutzer (alle Nutzer nutzen die KI-Einstellung des Servers), Obsidian-Synchronisierung für Nutzer.

## Capabilities

### New Capabilities
- `nutzer-konten`: Konten, Einladung, Login und Sitzungen; jeder Nutzer sieht und ändert nur seine eigenen Daten; lokaler Einzelnutzer-Betrieb ohne Konten.
- `nutzer-vault`: Datenbestand eines Nutzers als Obsidian-Vault aus verlinkten Markdown-Notizen, Bearbeiten von Hand, abgeleitete Notizen, Übernahme der Altdaten.

### Modified Capabilities

## Impact

- `web/lib/store.ts`: Dokumente lesen und schreiben Notizen im Vault des angemeldeten Nutzers statt JSON-Dateien.
- `web/lib/activities.ts`, `web/lib/garmin.ts`, `web/lib/knowledge.ts`, `web/lib/rag.ts`, `web/lib/template.ts`: Pfade pro Nutzer, Wissensbasis wird durch den Vault ersetzt.
- `web/proxy.ts`: Login-Prüfung und Hostname aus der Konfiguration.
- Alle Routen unter `web/app/api/`: laufen im Kontext des angemeldeten Nutzers.
- Neue Routen und Seiten für Login und Einladung. Neues Skript für den Betreiber zum Einladen von Nutzern.
- `frontend/app.js`, `web/lib/claude-shim.js`: Nutzer-ID statt fest `local`, Abmelden, Garmin nur für den Betreiber.
- Neue Abhängigkeit: ein YAML-Parser für das Frontmatter (z. B. `yaml`).
- README und AI_GUIDE: gehosteter Betrieb, Einladung, Vault-Struktur.
