# Laufwerk

Lauf-Dashboard mit KI-Coach für den eigenen Rechner. Aktivitäten kommen über [Intervals.icu](https://intervals.icu) von Garmin, Coros, Polar, Suunto und anderen Uhren, der Trainingsplan geht auf demselben Weg zurück auf die Uhr.

- **Übersicht:** heutige Einheit, Tagesform, Wochenumfang, Fitness und Ermüdung, Prognosen, Pace-Zonen
- **Kalender:** geplante und gelaufene Einheiten, mit Kurven, Splits und Runden zu jedem Lauf
- **Plan:** Die KI erstellt den Trainingsplan aus deinen Daten, deinem Ziel und deinen Wünschen. Einheiten verschiebst du mit der Maus
- **Coach:** Chat neben jeder Ansicht. Er kennt deine Daten, ändert den Plan und wertet deine Woche aus
- **Synchronisieren:** holt neue Aktivitäten und schickt die nächsten 14 Tage als Workouts an Intervals.icu und von dort an die Uhr

> Kein offizielles Produkt von Garmin oder Intervals.icu. Keine medizinische Beratung.

## Vorbereiten

**1. Intervals.icu** (kostenlos)

1. Konto auf [intervals.icu](https://intervals.icu) anlegen.
2. Einstellungen → Verbindungen: Uhr verbinden und „Geplante Trainingseinheiten hochladen“ aktivieren. Ältere Aktivitäten holst du mit „Alte Daten herunterladen“. Strava allein reicht nicht, weil Intervals.icu Strava-Aktivitäten nicht weitergibt.
3. Einstellungen → „Developer Settings“: API-Schlüssel erzeugen. Du trägst ihn später in Laufwerk ein.

**2. KI**, eine davon. Mit der Mac- oder Windows-App musst du für ein Abo nichts vorbereiten, sie richtet Claude Code oder Codex beim ersten Start ein:

| KI | Vorbereitung ohne App |
|---|---|
| Claude-Abo | `curl -fsSL https://claude.ai/install.sh \| bash`, dann `claude` starten und anmelden |
| ChatGPT-Abo | `curl -fsSL https://chatgpt.com/codex/install.sh \| sh`, dann `codex login` |
| Claude API, OpenAI API, Gemini | API-Schlüssel, Abrechnung nach Verbrauch |
| Lokales Modell | Ollama oder LM Studio |

Unter Windows stehen die Installationsbefehle bei [Claude Code](https://docs.claude.com/en/docs/claude-code) und [Codex](https://github.com/openai/codex).

## Installieren

### Mac-App

Ab macOS 13, ohne Terminal und Browser.

1. In diesem Repo: *Actions* → *Mac-App* → letzter Lauf → *Artifacts* → `Laufwerk-Mac`. `arm64` ist für Apple-Prozessoren (M1 und neuer), `x64` für Intel.
2. DMG öffnen, Laufwerk in *Programme* ziehen und starten.
3. Beim ersten Start blockiert macOS die App, weil sie nicht bei Apple beglaubigt ist. Freigeben: *Systemeinstellungen → Datenschutz & Sicherheit → Dennoch öffnen*.
4. KI wählen. Bei einem Abo installiert Laufwerk auf Wunsch Claude Code oder Codex und öffnet die Anmeldeseite im Browser. Später änderst du die KI im Menü *KI*.

### Windows-App

Einmal selbst bauen, braucht [Node.js](https://nodejs.org) ab Version 20:

```bash
git clone https://github.com/marcgabschneider/Laufwerk.git
cd Laufwerk/web && npm install
cd ../desktop && npm install && npm run exe
```

`desktop/dist/Laufwerk-…-x64.exe` installiert Laufwerk mit Symbol auf dem Desktop. Die KI-Einrichtung läuft wie auf dem Mac.

### Aus dem Quellcode (Windows, Linux, macOS)

Braucht [Node.js](https://nodejs.org) ab Version 20.

```bash
git clone https://github.com/marcgabschneider/Laufwerk.git
cd Laufwerk/web
npm install
cp .env.example .env.local   # KI eintragen, siehe Konfiguration
npm run build
npm start                    # http://127.0.0.1:3000
```

Nach einem Update `npm install` und `npm run build` wiederholen.

## Loslegen

1. **Registrieren** mit E-Mail und Passwort (mindestens 10 Zeichen). Das Konto gibt es nur auf deinem Rechner.
2. **API-Schlüssel** von Intervals.icu eintragen und **Verbinden**. Danach fragt Laufwerk dein Profil ab und lädt deine Aktivitäten.
3. **Plan** → Ziel, Datum und Wünsche angeben → **Plan erstellen**.
4. **Synchronisieren** schickt die Einheiten an die Uhr.

## Konfiguration

In `web/.env.local`, in der App über das Menü *KI* → *API-Schlüssel oder lokales Modell*. Danach Laufwerk neu starten.

| Variable | Bedeutung |
|---|---|
| `LLM_API_STYLE` | `claude-cli` (Claude-Abo), `codex-cli` (ChatGPT-Abo), `anthropic` (Claude API), `openai` (OpenAI, Gemini, Ollama, LM Studio und andere kompatible) |
| `LLM_MODEL` | Modell, z. B. `sonnet` bei `claude-cli`; bei `codex-cli` leer lassen |
| `LLM_BASE_URL` | nur mit API, z. B. `https://api.openai.com/v1`, `https://generativelanguage.googleapis.com/v1beta/openai/`, `http://localhost:11434/v1` |
| `LLM_API_KEY` | nur mit API |
| `CLAUDE_BIN`, `CODEX_BIN` | Pfad zum Programm, falls Laufwerk es nicht findet |
| `LAUFWERK_UPLOAD_DAYS` | so viele Tage gehen als Workouts an Intervals.icu (Standard 14) |
| `LAUFWERK_DATA_DIR` | Datenordner, falls nicht der Standard (siehe unten); in der App mit vollem Pfad |

- **Websuche** nutzt nur der Coach, nicht die Planung. Lokale Modelle haben keine. Bei der Claude API muss sie in der Anthropic Console erlaubt sein.
- **Gemini:** Der Coach kann den Plan dort noch nicht selbst ändern.
- **ChatGPT-Abo:** Laufwerk schaltet in Codex das Ausführen von Befehlen und das Lesen von Dateien ab. Die Nutzung zählt zum Limit des Abos und ist nur für dich selbst gedacht; für Automatisierung empfiehlt OpenAI API-Schlüssel.
- **Coach und Planer anpassen:** Die Prompts und das Trainingswissen liegen in `web/prompts/`. Eigene Fassungen in `<Datenordner>/shared/prompts/` haben Vorrang.

## Daten und Datenschutz

- Alles liegt lokal im Datenordner. Backup: Ordner kopieren.
  - aus dem Quellcode: `web/data/`
  - Mac-App: `~/Library/Application Support/Laufwerk/daten`
  - Windows-App: `%APPDATA%\Laufwerk\daten`
- Dort steht auch dein Intervals.icu-Schlüssel im Klartext. Den Ordner also nicht weitergeben. „Trennen“ in den Einstellungen löscht den Schlüssel.
- Aktivitäten und Workouts laufen über Intervals.icu. Für Coach und Plan gehen Zusammenfassungen deiner Trainingsdaten an die gewählte KI, mit einem lokalen Modell bleiben sie auf dem Rechner.
- Intervals.icu hat angekündigt, den API-Zugriff auf Garmin-Daten eventuell einzuschränken. Dann bleibt der Import von Dateien (`.fit`, `.gpx`, `.csv`).

Gespeichert wird je Nutzer in Markdown-Notizen unter `users/<id>/`, die du auch in Obsidian öffnen kannst. Werte im Kopf einer Notiz darfst du ändern, eigener Text gehört unter `## Notizen`. Notizen mit `erzeugt: true` schreibt Laufwerk neu.

## Für mehrere Nutzer hosten

- Hostnamen mit `LAUFWERK_HOSTS=lauf.example.de` freigeben und über einen HTTPS-Proxy ausliefern, der `X-Forwarded-Proto` setzt.
- Jeder kann sich registrieren. Nur mit Einladung geht es über `LAUFWERK_SIGNUP=invite` und `LAUFWERK_URL=https://lauf.example.de npm run nutzer -- einladen name@example.de`.
- Alle nutzen die KI des Servers. Ein Claude- oder ChatGPT-Abo ist dafür nicht gedacht. Für viele Nutzer verlangt Intervals.icu außerdem OAuth statt persönlicher Schlüssel.

## Wenn etwas nicht klappt

| Problem | Lösung |
|---|---|
| „Keine KI verbunden“ | Einstellungen prüfen; `claude auth status` oder `codex login status` im Terminal |
| Intervals.icu lehnt den Zugang ab | API-Schlüssel neu erzeugen und neu verbinden |
| Wenige oder keine Aktivitäten | Bei Intervals.icu die Verbindung prüfen und „Alte Daten herunterladen“ |
| Workouts fehlen auf der Uhr | Bei Intervals.icu „Geplante Trainingseinheiten hochladen“ aktivieren |
| App startet nicht | Protokoll `laufwerk.log`, liegt neben dem Datenordner der App |

## Entwicklung

```
frontend/    Oberfläche (app.html, app.js)
engine/      Trainingslogik: Zonen, Belastung, Prognosen, Workout-Notation, FIT-Export
web/         Next.js-Server: Schnittstellen, Speicher, KI, Intervals.icu, Prompts
desktop/     Mac- und Windows-App (Electron) um den Server
openspec/    Anforderungen und Änderungen
```

```bash
cd web && npm run dev                      # Entwicklungsserver auf http://127.0.0.1:3000
cd engine && npm install                   # einmalig, für die Tests
cd web && npm test                         # Tests für Trainingslogik und Server
cd desktop && npm install && npm start     # App-Fenster starten; Tests: npm test
cd desktop && npm run dmg                  # DMG bauen, nur auf einem Mac
cd desktop && npm run exe                  # Windows-Installer bauen
```

Änderungen in `frontend/` zeigt der Entwicklungsserver erst nach `npm run ui` in `web/`.

## Lizenz

[MIT](LICENSE). Danke an [Intervals.icu](https://intervals.icu) für die offene API und an das [Garmin FIT SDK](https://developer.garmin.com/fit/) zum Testen des Workout-Exports.
