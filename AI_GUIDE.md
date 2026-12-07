# AI_GUIDE – Laufwerk für KI-Assistenten

Diese Datei richtet sich an KI-Assistenten (Claude, ChatGPT, Gemini, Copilot …), die einem Nutzer helfen, Laufwerk zu installieren, zu verstehen, Fehler zu beheben oder anzupassen. Sie beschreibt Zweck, Architektur, Abläufe und typische Probleme. Antworte dem Nutzer in seiner Sprache; die App selbst ist deutschsprachig.

## 1. Was Laufwerk ist

Ein lokales Web-Dashboard für Läufer (Rad und Kraft werden mit angezeigt):

- liest Aktivitäten aus **Garmin Connect** über das separate Open-Source-Projekt **[garmin-mcp](https://github.com/NoaMatout/garmin-mcp)**
- berechnet Leistungswerte (kritische Geschwindigkeit, VDOT, LT1/LT2, Pace-Zonen, Prognosen) und Belastung (CTL/ATL/TSB, ACWR)
- lässt eine **KI den Trainingsplan komplett selbst schreiben** (keine festen Planregeln im Code)
- bietet einen **KI-Coach-Chat**, der Plan-Einheiten per Tool-Aufruf ändern kann
- sendet geplante Einheiten als strukturierte Workouts an **Garmin Connect** (Kalender → Uhr)

Alles läuft lokal: Next.js-Server auf `127.0.0.1:3000`, Daten als JSON-Dateien. Nur die KI-Anfragen gehen – je nach Konfiguration – an einen externen Anbieter.

## 2. Architektur

```
Browser (frontend/app.js, eine Seite)
   │  fetch /api/...
   ▼
Next.js-Server (web/)
   ├── lib/store.ts        Nutzerkontext und Pfade; lib/vault.ts: Notizen im Vault
   ├── lib/knowledge.ts    erzeugt die berechneten Notizen (Belastung, Historie, Wochen, Wettkämpfe)
   ├── lib/rag.ts          wählt passende Abschnitte (BM25, optional Embeddings)
   ├── lib/llm.ts          KI-Anbindung: claude-cli | anthropic | openai-kompatibel
   ├── lib/garmin.ts       ruft scripts/garmin_bridge.py über `uv run` im garmin-mcp-Ordner auf
   └── engine (runengine.js)  Berechnungen, Workout-Notation, FIT-Export
                │
                ▼
garmin-mcp (~/garmin-mcp, Python, eigene DuckDB-Datenbank + Garmin-Token)
                │
                ▼
Garmin Connect
```

Die Oberfläche (`frontend/app.html` + `frontend/app.js`) wird beim Build zusammen mit `engine/runengine.js` und `web/lib/claude-shim.js` zu `web/lib/ui/index.html` gebündelt (`web/scripts/build-ui.mjs`). `claude-shim.js` stellt der Oberfläche `window.claude.use('db' | 'user' | 'sample' | 'downloads')` bereit und leitet diese Aufrufe an die Server-Routen weiter.

## 3. Installation (Schritt für Schritt mit dem Nutzer)

Reihenfolge einhalten; nach jedem Schritt das Ergebnis prüfen.

1. **Voraussetzungen prüfen:** macOS oder Linux, `git`, `curl`, `uv` (`uv --version`). Node.js ≥ 20 ist optional, `start.sh` lädt es sonst nach `.runtime/`.
2. **Repo klonen:** `git clone https://github.com/marcgabschneider/Laufwerk.git laufwerk && cd laufwerk`
3. **garmin-mcp installieren:**
   ```bash
   git clone https://github.com/NoaMatout/garmin-mcp.git ~/garmin-mcp
   cd ~/garmin-mcp && uv sync && uv run garmin-mcp setup
   ```
   - `setup` ist interaktiv. **Der Nutzer gibt E-Mail, Passwort und ggf. MFA-Code selbst im Terminal ein. Bitte niemals um das Garmin-Passwort im Chat.**
   - Prüfen: `uv run garmin-mcp info` zeigt Anzahl und Zeitraum der Aktivitäten; `uv run garmin-mcp status` zeigt `cffi: ok`.
   - Für den Workout-Upload: `GARMIN_ENABLE_WRITES=true` in `~/garmin-mcp/.env`.
4. **KI wählen:**
   - Claude-Abo: Claude Code installieren (`curl -fsSL https://claude.ai/install.sh | bash`), einmal `claude` starten und anmelden. Prüfen: `claude auth status` → `"loggedIn": true`.
   - API-Schlüssel (Anthropic/OpenAI) oder lokales Modell: wird von `start.sh` abgefragt. Schlüssel gibt der Nutzer selbst im Terminal ein.
5. **Starten:** `./start.sh` im Repo-Ordner. Erster Lauf: KI-Auswahl → `web/.env.local`, `npm install`, `npm run build`, Server startet, Browser öffnet sich.
6. **In der App:** „Synchronisieren“ → Einstellungen → Nutzerprofil ausfüllen → Plan erstellen → erneut „Synchronisieren“.

## 4. Konfiguration (`web/.env.local`)

| Variable | Werte / Bedeutung |
|---|---|
| `LLM_API_STYLE` | `claude-cli` – Claude Code CLI (`claude -p`), nutzt das Abo, kein Schlüssel; `anthropic` – Claude Messages API; `openai` – OpenAI Chat Completions und kompatible Endpunkte (Ollama, LM Studio, OpenRouter) |
| `LLM_MODEL` | bei `claude-cli`: `sonnet`, `opus`, `haiku`; sonst die Modell-ID des Anbieters |
| `LLM_BASE_URL` | z. B. `https://api.openai.com/v1`, `http://localhost:11434/v1` |
| `LLM_API_KEY` | API-Schlüssel (nicht bei `claude-cli` und lokalen Modellen) |
| `CLAUDE_BIN` | Pfad zur Claude-CLI, Standard `~/.local/bin/claude` |
| `EMBEDDING_*` | optional, Vektorsuche für die Wissensbasis |
| `GARMIN_MCP_DIR` | Ordner von garmin-mcp, Standard `~/garmin-mcp` |
| `UV_BIN` | Pfad zu `uv`, Standard `~/.local/bin/uv` bzw. `uv` |
| `GARMIN_UPLOAD_DAYS` | Tage ab heute, die als Workouts an Garmin gehen (Standard 14) |
| `LAUFWERK_DATA_DIR` | Datenordner, Standard `web/data` |
| `LAUFWERK_PORT` | (Umgebungsvariable für `start.sh`) Port, Standard 3000 |

Websuche beim Plan erstellen: Findet der Planer keinen Plan im eingebauten Katalog (laufszene.de, 10 km, Halbmarathon, Marathon), sucht die KI selbst im Web. Das geht mit `claude-cli`, `anthropic` (Websuche und Web-Fetch müssen in der Anthropic Console für die Organisation erlaubt sein), OpenAI (`https://api.openai.com/v1`) und Gemini (`https://generativelanguage.googleapis.com/v1beta/openai/`, gleicher Schlüssel). Lokale Modelle und andere Endpunkte haben keine Websuche; dann entsteht der Plan frei.

Nach Änderungen an `.env.local` den Server neu starten.

## 5. Daten (`web/data/`)

Jeder Nutzer hat einen Obsidian-Vault `web/data/users/<id>/` (lokal: `local`). Die Markdown-Notizen sind die Datenbank: Frontmatter = Quelle der Wahrheit, Text darunter wird erzeugt, nur `## Notizen` bleibt. Code: `web/lib/vault.ts` (Notizen, Abbild Dokument ↔ Notizen), `web/lib/store.ts` (Nutzerkontext per AsyncLocalStorage), `web/lib/knowledge.ts` (erzeugte Notizen), `web/lib/auth.ts` (Konten, Sitzungen).

| Notiz | Inhalt |
|---|---|
| `Profil.md`, `Leistung.md` | Profil mit Bestleistungen; Garmin-Werte im Frontmatter (`vo2max_verlauf` = Verlauf), Text mit Zonen, Prognosen |
| `Plan.md`, `Plan/W<nn> <Datum>.md`, `Vorlage.md` | Plan (`goal`, `rpPace` in s/km), Wochen mit `days[]` (`date, dow (0=Mo), type, title, dsl, notes`), Vorlage |
| `Check-ins/<Datum>.md`, `Coach/<Datum> <Titel>.md` | Check-ins; Gespräche als Callouts (`> [!question] Du · <ISO>`) |
| `Training/<Jahr>/<Datum> <Name>.md` | Aktivität: `date, sport (run/bike/swim/other), distance (m), duration (s), hr, maxHr, race, name, source, start (ISO UTC)` |
| `Belastung.md`, `Historie.md`, `Training/Wochen/<Jahr>-W<nn>.md`, `Wettkämpfe/…`, `Konto.md` | erzeugt (`erzeugt: true`), werden bei jeder Datenänderung neu geschrieben |
| `.laufwerk/` | intern: `sync/garmin.json` (welche Workouts auf Garmin liegen), `imports/`, `logs/ki-*.jsonl`, Embeddings |
| `konten.json`, `.auth/`, `shared/`, `sicherung-<Datum>/` | Konten und Sitzungen (nur Hashes), Vorlagen-Cache und Prompt-Anpassungen für alle, Sicherung der Alt-JSONs |

Diese Daten sind persönlich und gehören nicht ins Git (`.gitignore`).

## 6. Wichtige Abläufe

- **Synchronisieren:** `POST /api/garmin/download` → `garmin_bridge.py sync` (über den garmin-mcp-Worker, falls er läuft, sonst direkt) → `garmin_bridge.py activities` → Zusammenführen in `activities/`. Danach, falls ein Plan existiert, `POST /api/garmin/upload`: Einheiten der nächsten `GARMIN_UPLOAD_DAYS` Tage werden in Garmin-Workouts übersetzt, angelegt und eingeplant. Geänderte Tage ersetzen das alte Laufwerk-Workout; fremde Workouts werden nie angefasst.
- **Aktivitätsdetails:** `GET /api/garmin/activity?start=<ISO>` → Zusammenfassung, Runden, km-Splits (Bewegungszeit), Zeitreihen aus der garmin-mcp-Datenbank.
- **Plan erstellen:** Die Oberfläche baut einen Prompt aus Ziel, Zielzeit oder Modus, Lauftagen, Zeitfenstern, Wünschen, Profil, Leistungswerten, 16 Wochen Umfang und den Aktivitäten der letzten 28 Tage und ruft `POST /api/ai` (mode `plan`, JSON) auf. Die KI entscheidet Phasen, Umfang und Einheiten selbst. Geprüft wird nur die Workout-Notation; ungültige Einheiten werden verworfen.
- **Coach:** `POST /api/ai` (mode `coach`) mit System-Prompt `web/prompts/coach.md` plus Wissensbasis-Kontext. Tools im Browser: `get_workouts`, `set_workout`, `remove_workout`, `move_workout`. Bei `claude-cli` werden Tool-Aufrufe über ein JSON-Schema (`--json-schema`) abgebildet.
- **Workout-Notation (DSL):** `WU 15min Z2; 4x(8min Z4, 2min Z1); CD 10min Z1`, Ziele `Z1–Z6`, `RP` (Renntempo) oder `4:30-4:40`. Vollständig in `web/prompts/workout-notation.md`.

## 7. Server-Routen

| Route | Zweck |
|---|---|
| `GET /` | Oberfläche |
| `GET /api/me` | Status: KI aktiv, Garmin eingerichtet, letzte Syncs |
| `GET/PUT/PATCH/DELETE /api/doc?path=data/users/<uid>/<name>` (nur die eigene `uid`, siehe `/api/me`) | Profil, Plan, Check-ins, Chat, Aktivitäten lesen/schreiben |
| `POST /api/ai` | KI-Aufruf (`mode`: `coach`, `plan`, `general`) |
| `POST /api/import` | CSV/FIT/GPX-Dateien importieren |
| `POST /api/knowledge` | erzeugte Notizen neu schreiben |
| `GET /api/vault.zip` | eigener Vault als ZIP |
| `POST /api/auth/login`, `/logout`, `/einladung` | Anmeldung (nur mit Konten, sonst lokal ohne Login) |
| `POST /api/garmin/download` | Aktivitäten von Garmin holen |
| `GET/POST /api/garmin/upload` | Vorschau / Plan an Garmin senden |
| `GET /api/garmin/status` | Zustand von garmin-mcp (Datenbank, Worker, Schreibrecht) |
| `GET /api/garmin/activity?start=` | Details einer Aktivität |

## 8. Fehlerbehebung

| Symptom | Ursache / Lösung |
|---|---|
| „garmin-mcp nicht gefunden“ | `GARMIN_MCP_DIR` in `web/.env.local` auf den richtigen Ordner setzen |
| Sync meldet 429 / blockiert | Garmin-Ratenlimit oder Bot-Schutz. Später erneut; ggf. in garmin-mcp `GARMIN_BACKEND=playwright` (siehe dessen README) |
| Sync meldet Auth-Fehler | Token abgelaufen: `cd ~/garmin-mcp && uv run garmin-mcp auth` (Nutzer gibt Daten selbst ein) |
| „Schreiben nach Garmin ist aus“ | `GARMIN_ENABLE_WRITES=true` in `~/garmin-mcp/.env` |
| „Datenbank ist gesperrt“ | garmin-mcp-Worker schreibt gerade; kurz warten und erneut versuchen |
| Coach/Plan-Button deaktiviert, „Keine KI verbunden“ | `web/.env.local` prüfen; bei `claude-cli`: `claude auth status`, Pfad `CLAUDE_BIN` |
| KI-Antwort „Limit erreicht“ | Nutzungslimit des Abos bzw. API-Kontingent |
| Plan enthält weniger Einheiten als erwartet | Einheiten mit ungültiger Workout-Notation wurden verworfen (Hinweis erscheint); Plan neu erstellen |
| Port 3000 belegt | `LAUFWERK_PORT=3001 ./start.sh` |
| Änderungen an `frontend/` sichtbar machen | `cd web && npm run build` (oder `./start.sh`, baut bei Änderungen neu), dann Seite neu laden |
| Keine Detaildaten bei einer Aktivität | nur Garmin-Aktivitäten haben Splits und Kurven; manuelle Importe nur Grundwerte |

## 9. Anpassen

- **Coach-Verhalten:** `web/prompts/coach.md`. Eine eigene Version unter `web/data/shared/prompts/coach.md` hat Vorrang und bleibt bei Updates erhalten.
- **Planer:** Der Prompt steht in `frontend/app.js` (`makePlanAI`), der System-Prompt in `web/prompts/planner.md`.
- **Neuer KI-Anbieter:** `web/lib/llm.ts` – `chat()` muss das Anthropic-Blockformat (`text`, `tool_use`) zurückgeben.
- **Berechnungen:** `engine/runengine.js`; Tests unter `engine/test/`.
- Nach Code-Änderungen: `cd web && npm test && npm run build`.

## 10. Regeln für Assistenten

- Zugangsdaten (Garmin-Passwort, API-Schlüssel) gibt der Nutzer selbst im Terminal ein – nie im Chat abfragen, nie in Dateien schreiben, die ins Git gehen.
- `web/data/`, `web/.env.local` und `~/garmin-mcp/.env` niemals committen oder teilen.
- Vor dem Senden an Garmin erklären, was passiert (Workouts `LW · …` in den nächsten 14 Tagen).
- Keine medizinischen Diagnosen; bei Beschwerden ärztliche Abklärung empfehlen.
- Werte unterscheiden: gemessen (Uhr), berechnet (z. B. CTL), geschätzt (z. B. VDOT, Zonen).
