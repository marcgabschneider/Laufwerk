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

Websuche beim Plan erstellen: Findet der Planer keinen Plan im eingebauten Katalog (laufszene.de, 10 km, Halbmarathon, Marathon), sucht die KI selbst im Web. Das geht mit `claude-cli`, `anthropic` (Websuche und Web-Fetch müssen in der Anthropic Console für die Organisation erlaubt sein), OpenAI (`https://api.openai.com/v1`) und Gemini (`https://generativelanguage.googleapis.com/v1beta/openai/`, gleicher Schlüssel). Lokale Modelle und andere Endpunkte haben keine Websuche; dann entsteht der Plan frei.

Die Prompts für Coach und Planer liegen in `web/prompts/` und können angepasst werden.

## Daten und Datenschutz

- Alle Trainingsdaten, Profil, Plan und Chat liegen lokal in `web/data/users/<id>/` (nicht im Git) als Markdown-Notizen: ein Obsidian-Vault (siehe unten).
- Garmin-Daten und das Login-Token verwaltet garmin-mcp in seinem eigenen Ordner.
- Für Coach und Planer werden Zusammenfassungen deiner Trainingsdaten an die gewählte KI geschickt (bei Claude/OpenAI also an deren Server). Mit einem lokalen Modell bleibt alles auf dem Rechner.
- Backup: Ordner `web/data/` kopieren.

### Vault (Obsidian) und mehrere Nutzer

Jeder Nutzer hat einen Vault `web/data/users/<id>/` (lokal ohne Konten: `users/local/`). Du kannst ihn in Obsidian als Vault öffnen: `Profil`, `Leistung`, `Belastung`, `Historie`, `Plan` mit Wochen, `Check-ins/`, `Coach/`, `Training/` (jede Aktivität, dazu `Wochen/`) und `Wettkämpfe/`, verbunden über Wikilinks (Graph-Ansicht).

- Das Frontmatter ist die Quelle der Wahrheit: Werte dort (z. B. Max-HF in `Profil.md`) kannst du von Hand ändern, Laufwerk übernimmt sie beim nächsten Laden. Eigener Text gehört unter `## Notizen` am Ende einer Notiz, er bleibt erhalten.
- Notizen mit `erzeugt: true` (Belastung, Historie, Wochen, Wettkämpfe, Konto) berechnet Laufwerk neu, Änderungen daran werden überschrieben. Ist das Frontmatter einer Notiz kaputt, wird sie übersprungen, in den Einstellungen gemeldet und nicht überschrieben.
- Gleichzeitig in der App und in Obsidian dieselbe Notiz zu ändern ist nicht abgesichert: wer zuletzt speichert, gewinnt.
- Alte JSON-Daten übernimmt Laufwerk beim ersten Start in `users/local/` und legt eine Sicherung in `web/data/sicherung-<Datum>/` an.
- In den Einstellungen lädt jeder Nutzer seinen Vault als ZIP herunter.

Anmeldung: Laufwerk verlangt beim Öffnen immer E-Mail und Passwort (mind. 10 Zeichen), auch lokal. Der Browser merkt sich die Anmeldung 30 Tage. Wer sich mit einer neuen E-Mail registriert, startet mit leerem Laufwerk und verbindet danach Garmin über den Button „Mit Garmin verbinden“ (Garmin-E-Mail, Passwort und ggf. Zwei-Faktor-Code; gespeichert wird nur das Login-Token, nicht das Passwort). Das erste Konto wird Betreiber und übernimmt deine bisherigen Daten. Nach 5 Fehlversuchen in 15 Minuten ist die Anmeldung 15 Minuten gesperrt.

Gehosteter Betrieb für mehrere Nutzer:

1. Hostnamen freigeben: `LAUFWERK_HOSTS=lauf.example.de` (kommagetrennt), und per HTTPS-Proxy (z. B. Caddy, nginx) mit `X-Forwarded-Proto` ausliefern; dann bekommt das Sitzungs-Cookie `Secure`.
2. Registrierung ist offen. Mit `LAUFWERK_SIGNUP=invite` geht es nur per Einladung: `cd web && LAUFWERK_URL=https://lauf.example.de npm run nutzer -- einladen name@example.de` (Link einmalig, 7 Tage gültig; braucht die Entwicklungsabhängigkeit `tsx`). Eine Einladung für eine bekannte E-Mail setzt das Passwort neu, der Vault bleibt.

Einschränkungen: Die Garmin-Anbindung nutzt die inoffizielle Anmeldung von garmin-mcp (Garmin bietet für private Apps keine Weiterleitung mit „Autorisieren“-Knopf). Alle Nutzer verwenden die KI-Einstellung des Servers, bei `claude-cli` also das Abo des Betreibers. Bei offener Registrierung kann sich jeder, der die Adresse kennt, registrieren und diese KI nutzen.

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
