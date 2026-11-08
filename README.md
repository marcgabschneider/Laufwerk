# Laufwerk

Lokales Lauf-Dashboard mit Garmin-Anbindung und KI-Coach. Läuft komplett auf deinem Rechner.

- **Übersicht:** Check-in, heutige Einheit, Wochenumfang, Intensitätsverteilung, Fitness/Ermüdung (CTL/ATL/TSB), Leistung & Prognosen, Pace-Zonen, VO₂max-Schätzung (VDOT)
- **Kalender:** geplante und erledigte Einheiten; Klick auf eine Aktivität zeigt alle Werte, Puls-/Pace-/Höhen-/Leistungskurve, km-Splits und Runden der Uhr
- **Plan:** die KI erstellt den kompletten Trainingsplan aus deinen Daten, Zielen, Zeitfenstern und Wünschen
- **Coach:** Chat mit einem KI-Ausdauercoach, der deine Daten kennt und den Plan direkt anpassen kann
- **Synchronisieren:** ein Klick holt neue Aktivitäten von Garmin und legt die nächsten 14 Tage als Workouts in deinen Garmin-Kalender

> Kein offizielles Garmin-Produkt. Keine medizinische Beratung.

## Wie es funktioniert

```
Garmin Connect ──► garmin-mcp (lokal, Python) ──► Laufwerk (lokal, Node.js) ──► Browser
                                                        │
                                                        └──► KI: Claude-Abo, Claude API, OpenAI oder lokales Modell
```

Die Garmin-Anbindung übernimmt **[garmin-mcp](https://github.com/NoaMatout/garmin-mcp)** von NoaMatout. Laufwerk ruft es über ein kleines Brückenskript auf (`web/scripts/garmin_bridge.py`), um Aktivitäten zu lesen und Workouts anzulegen.

## Voraussetzungen

- macOS oder Linux
- `git`, `curl`
- [uv](https://docs.astral.sh/uv/) (für garmin-mcp; installiert Python 3.12 bei Bedarf selbst)
- eine KI, eine der folgenden:
  - **Claude-Abo** über [Claude Code](https://docs.claude.com/en/docs/claude-code) (kein API-Schlüssel nötig)
  - **Claude API** oder **OpenAI/ChatGPT API** (API-Schlüssel, Abrechnung pro Nutzung)
  - **lokales Modell** über Ollama oder LM Studio
- Node.js ≥ 20 ist optional – das Startskript lädt es sonst automatisch in `.runtime/`

## Installation

### 1. Laufwerk klonen

```bash
git clone https://github.com/marcgabschneider/Laufwerk.git laufwerk
cd laufwerk
```

### 2. garmin-mcp installieren und bei Garmin anmelden

```bash
git clone https://github.com/NoaMatout/garmin-mcp.git ~/garmin-mcp
cd ~/garmin-mcp
uv sync
uv run garmin-mcp setup
```

`setup` fragt nach deinen Garmin-Zugangsdaten (Eingabe unsichtbar, inkl. Zwei-Faktor-Code), legt die lokale Datenbank an und lädt erste Aktivitäten. Danach kannst du das Passwort aus `~/garmin-mcp/.env` löschen – das gespeicherte Token reicht.

Damit Laufwerk Workouts an Garmin senden darf, in `~/garmin-mcp/.env` setzen:

```
GARMIN_ENABLE_WRITES=true
```

Mehr Aktivitäten nachladen (optional):

```bash
cd ~/garmin-mcp && uv run garmin-mcp sync --limit 200
```

Liegt garmin-mcp woanders, den Pfad später in `web/.env.local` als `GARMIN_MCP_DIR` eintragen.

### 3. KI vorbereiten (nur für das Claude-Abo)

```bash
curl -fsSL https://claude.ai/install.sh | bash
claude
```

Einmal in Claude Code anmelden, dann beenden. Für API-Schlüssel oder lokale Modelle ist nichts vorzubereiten – das Startskript fragt danach.

### 4. Starten

```bash
./start.sh
```

oder auf dem Mac Doppelklick auf `Laufwerk starten.command`.

Beim ersten Start: Node.js einrichten (falls nötig), KI auswählen, Pakete installieren, App bauen. Danach öffnet sich http://127.0.0.1:3000.

### 5. Einrichten in der App

1. **Synchronisieren** (oben rechts) – lädt deine Garmin-Aktivitäten.
2. **Einstellungen → Nutzerprofil** – Alter, Größe, Gewicht, Max-HF, Ruhe-HF eintragen.
3. **Plan** – Ziel, Datum, optional Zielzeit oder Modus (Locker/Base/All-in), Lauftage, Zeit pro Wochentag und Wünsche angeben → **Plan erstellen**.
4. **Synchronisieren** – die nächsten 14 Tage landen als Workouts (`LW · …`) in deinem Garmin-Kalender.

## Konfiguration

`web/.env.local` (wird beim ersten Start aus `web/.env.example` erzeugt):

| Variable | Bedeutung |
|---|---|
| `LLM_API_STYLE` | `claude-cli` (Claude-Abo), `anthropic` (Claude API), `openai` (OpenAI und kompatible Endpunkte) |
| `LLM_MODEL` | Modell, z. B. `sonnet` bei `claude-cli` |
| `LLM_BASE_URL`, `LLM_API_KEY` | Endpunkt und Schlüssel für API-Varianten |
| `GARMIN_MCP_DIR` | Ordner von garmin-mcp (Standard `~/garmin-mcp`) |
| `GARMIN_UPLOAD_DAYS` | Tage ab heute, die an Garmin gesendet werden (Standard 14) |
| `LAUFWERK_DATA_DIR` | Datenordner (Standard `web/data`) |

Die Prompts für Coach und Planer liegen in `web/prompts/` und können angepasst werden.

## Daten und Datenschutz

- Alle Trainingsdaten, Profil, Plan und Chat liegen lokal in `web/data/` (nicht im Git).
- Garmin-Daten und das Login-Token verwaltet garmin-mcp in seinem eigenen Ordner.
- Für Coach und Planer werden Zusammenfassungen deiner Trainingsdaten an die gewählte KI geschickt (bei Claude/OpenAI also an deren Server). Mit einem lokalen Modell bleibt alles auf dem Rechner.
- Backup: Ordner `web/data/` kopieren.

## Projektstruktur

```
start.sh                  Installation und Start
frontend/                 Oberfläche (app.html, app.js) – wird zu einer Seite gebaut
engine/runengine.js       Trainingslogik: Zonen, Belastung, Prognosen, Workout-Notation, FIT-Export
web/                      Next.js-Server
  app/api/                Schnittstellen (Daten, KI, Garmin, Import)
  lib/                    Speicher, KI-Anbindung, Wissensbasis, Garmin-Brücke
  prompts/                System-Prompts für Coach und Planer
  scripts/garmin_bridge.py  Aufruf von garmin-mcp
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

- [garmin-mcp](https://github.com/NoaMatout/garmin-mcp) für die Garmin-Anbindung
- [Garmin FIT SDK](https://developer.garmin.com/fit/) zum Testen des Workout-Exports

## Lizenz

[MIT](LICENSE)
