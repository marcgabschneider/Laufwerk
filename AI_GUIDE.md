# AI_GUIDE – Laufwerk für KI-Assistenten

Diese Datei richtet sich an KI-Assistenten (Claude, ChatGPT, Gemini, Copilot …), die einem Nutzer helfen, Laufwerk zu installieren, zu verstehen, Fehler zu beheben oder anzupassen. Sie beschreibt Zweck, Architektur, Abläufe und typische Probleme. Antworte dem Nutzer in seiner Sprache; die App selbst ist deutschsprachig.

## 1. Was Laufwerk ist

Ein lokales Web-Dashboard für Läufer (Rad und Kraft werden mit angezeigt):

- liest Aktivitäten über **[Intervals.icu](https://intervals.icu)** (kostenlos; verbindet selbst Garmin, Coros, Polar, Suunto, Wahoo u. a.; Strava-Aktivitäten gibt die API nicht heraus)
- berechnet Leistungswerte (kritische Geschwindigkeit, VDOT, LT1/LT2, Pace-Zonen, Prognosen) und Belastung (CTL/ATL/TSB, ACWR)
- lässt eine **KI den Trainingsplan komplett selbst schreiben** (keine festen Planregeln im Code)
- bietet einen **KI-Coach-Chat**, der Plan-Einheiten per Tool-Aufruf ändern kann
- sendet geplante Einheiten als strukturierte Workouts in den Intervals.icu-Kalender; von dort gehen sie an die Uhr

Laufwerk läuft lokal: Next.js-Server auf `127.0.0.1:3000`, Daten als Markdown-Notizen im Vault. Nach außen gehen die Anfragen an Intervals.icu (Aktivitäten, Workouts) und – je nach Konfiguration – die KI-Anfragen.

## 2. Architektur

```
Browser (frontend/app.js, eine Seite)
   │  fetch /api/...
   ▼
Next.js-Server (web/)
   ├── lib/store.ts        Nutzerkontext und Pfade; lib/vault.ts: Notizen im Vault
   ├── lib/knowledge.ts    erzeugt die berechneten Notizen (Belastung, Historie, Wochen, Wettkämpfe)
   ├── lib/rag.ts          wählt passende Abschnitte (BM25, optional Embeddings)
   ├── lib/llm.ts          KI-Anbindung: claude-cli | codex-cli | anthropic | openai-kompatibel
   ├── lib/intervals.ts    Intervals.icu-API: Verbinden, Aktivitäten, Details, Leistungswerte, Workouts
   └── engine (runengine.js)  Berechnungen, Workout-Notation, FIT-Export
                │
                ▼
Intervals.icu (REST-API, persönlicher API-Schlüssel je Nutzer)
                │
                ▼
Garmin Connect, Coros, Polar, Suunto … (verbindet der Nutzer bei Intervals.icu)
```

Die Oberfläche (`frontend/app.html` + `frontend/app.js`) wird beim Build zusammen mit `engine/runengine.js` und `web/lib/claude-shim.js` zu `web/lib/ui/index.html` gebündelt (`web/scripts/build-ui.mjs`). `claude-shim.js` stellt der Oberfläche `window.claude.use('db' | 'user' | 'sample' | 'downloads')` bereit und leitet diese Aufrufe an die Server-Routen weiter.

**Mac-App (`desktop/`):** Electron-Hülle. `main.js` startet den eigenständigen Next-Server (`LAUFWERK_DESKTOP=1`, `output: standalone`, gebaut mit `server-bauen.mjs`) auf einem freien Port und zeigt ihn in einem Fenster. Daten: `~/Library/Application Support/Laufwerk/daten`, KI-Einstellungen: `einstellungen.env` daneben, Protokoll: `laufwerk.log`. Das DMG baut GitHub Actions (`.github/workflows/mac-app.yml`). Probe: `npm test` in `desktop/`.

## 3. Installation (Schritt für Schritt mit dem Nutzer)

Reihenfolge einhalten; nach jedem Schritt das Ergebnis prüfen.

1. **Voraussetzungen prüfen:** macOS oder Linux, `git`, `curl`. Node.js ≥ 20 ist optional, `start.sh` lädt es sonst nach `.runtime/`.
2. **Repo klonen:** `git clone https://github.com/marcgabschneider/Laufwerk.git laufwerk && cd laufwerk`
3. **Intervals.icu vorbereiten (macht der Nutzer selbst im Browser):**
   - Konto auf https://intervals.icu anlegen (kostenlos).
   - Einstellungen → Verbindungen: Uhr verbinden (Garmin Connect, Coros, Polar, Suunto …; Strava reicht nicht, die API gibt Strava-Aktivitäten nicht heraus). Für Workouts auf der Uhr „Geplante Trainingseinheiten hochladen“ aktivieren. Ältere Aktivitäten mit „Alte Daten herunterladen“ nachladen.
   - Einstellungen → ganz unten „Developer Settings“ → API-Schlüssel erzeugen. **Den Schlüssel trägt der Nutzer selbst in Laufwerk ein; nie im Chat danach fragen.**
4. **KI wählen:**
   - Claude-Abo: Claude Code installieren (`curl -fsSL https://claude.ai/install.sh | bash`), einmal `claude` starten und anmelden. Prüfen: `claude auth status` → `"loggedIn": true`.
   - ChatGPT-Abo: Codex installieren (`curl -fsSL https://chatgpt.com/codex/install.sh | sh`), dann `codex login`. Prüfen: `codex login status`.
   - API-Schlüssel (Anthropic/OpenAI) oder lokales Modell: wird von `start.sh` abgefragt. Schlüssel gibt der Nutzer selbst im Terminal ein.
5. **Starten:** `./start.sh` im Repo-Ordner. Erster Lauf: KI-Auswahl → `web/.env.local`, `npm install`, `npm run build`, Server startet, Browser öffnet sich.
6. **In der App:** registrieren → API-Schlüssel eintragen und „Verbinden“ → Fragen zum Nutzerprofil beantworten (später unter Einstellungen) → Plan erstellen → „Synchronisieren“.

## 4. Konfiguration (`web/.env.local`)

| Variable | Werte / Bedeutung |
|---|---|
| `LLM_API_STYLE` | `claude-cli` – Claude Code CLI (`claude -p`), nutzt das Abo, kein Schlüssel; `codex-cli` – Codex CLI (`codex exec`) mit dem ChatGPT-Abo, Befehle, Dateizugriff und Unteragenten abgeschaltet; `anthropic` – Claude Messages API; `openai` – OpenAI Chat Completions und kompatible Endpunkte (Ollama, LM Studio, OpenRouter) |
| `LLM_MODEL` | bei `claude-cli`: `sonnet`, `opus`, `haiku`; bei `codex-cli` leer = Empfehlung von Codex; sonst die Modell-ID des Anbieters |
| `LLM_BASE_URL` | z. B. `https://api.openai.com/v1`, `http://localhost:11434/v1` |
| `LLM_API_KEY` | API-Schlüssel (nicht bei `claude-cli`, `codex-cli` und lokalen Modellen) |
| `CLAUDE_BIN` | Pfad zur Claude-CLI, Standard `~/.local/bin/claude` |
| `CODEX_BIN` | Pfad zur Codex-CLI, Standard: `codex` aus dem PATH |
| `EMBEDDING_*` | optional, Vektorsuche für die Wissensbasis |
| `LAUFWERK_UPLOAD_DAYS` | Tage ab heute, die als Workouts gesendet werden (Standard 14) |
| `LAUFWERK_DATA_DIR` | Datenordner, Standard `web/data` |
| `LAUFWERK_PORT` | (Umgebungsvariable für `start.sh`) Port, Standard 3000 |

Pläne entstehen ohne Internetsuche aus dem eingebauten Trainingswissen (`web/prompts/trainingsplanung.md` und `distanzen.md`) und deinen Daten. Websuche nutzt nur der Coach im Chat. Das geht mit `claude-cli`, `codex-cli`, `anthropic` (Websuche und Web-Fetch müssen in der Anthropic Console für die Organisation erlaubt sein), OpenAI (`https://api.openai.com/v1`) und Gemini (`https://generativelanguage.googleapis.com/v1beta/openai/`, gleicher Schlüssel; dort kann der Coach den Plan noch nicht selbst ändern). Lokale Modelle und andere Endpunkte haben keine Websuche; der Coach antwortet dann ohne.

Nach Änderungen an `.env.local` den Server neu starten.

## 5. Daten (`web/data/`)

Jeder Nutzer hat einen Obsidian-Vault `web/data/users/<id>/` (lokal: `local`). Die Markdown-Notizen sind die Datenbank: Frontmatter = Quelle der Wahrheit, Text darunter wird erzeugt, nur `## Notizen` bleibt. Code: `web/lib/vault.ts` (Notizen, Abbild Dokument ↔ Notizen), `web/lib/store.ts` (Nutzerkontext per AsyncLocalStorage), `web/lib/knowledge.ts` (erzeugte Notizen), `web/lib/auth.ts` (Konten, Sitzungen).

| Notiz | Inhalt |
|---|---|
| `Profil.md`, `Leistung.md` | Profil mit Bestleistungen; Werte der Uhr im Frontmatter (`source: intervals`, LTHR, Max-/Ruhe-HF, VO₂max, `vo2max_verlauf` = Verlauf), Text mit Zonen, Prognosen |
| `Plan.md`, `Plan/W<nn> <Datum>.md`, `Vorlage.md` | Plan (`goal`, `rpPace` in s/km), Wochen mit `days[]` (`date, dow (0=Mo), type, title, dsl, notes`), Vorlage |
| `Check-ins/<Datum>.md`, `Coach/<Datum> <Titel>.md` | Check-ins; Gespräche als Callouts (`> [!question] Du · <ISO>`) |
| `Training/<Jahr>/<Datum> <Name>.md` | Aktivität: `date, sport (run/bike/swim/other), distance (m), duration (s), hr, maxHr, race, name, source, start (ISO UTC)` |
| `Belastung.md`, `Historie.md`, `Training/Wochen/<Jahr>-W<nn>.md`, `Wettkämpfe/…`, `Konto.md` | erzeugt (`erzeugt: true`), werden bei jeder Datenänderung neu geschrieben |
| `.laufwerk/` | intern: `intervals.json` (API-Schlüssel, nie an den Browser), `sync/intervals.json` (letzter Abruf, gesendete Workouts), `imports/`, `logs/ki-*.jsonl`, Embeddings |
| `konten.json`, `.auth/`, `shared/`, `sicherung-<Datum>/` | Konten und Sitzungen (nur Hashes), Vorlagen-Cache und Prompt-Anpassungen für alle, Sicherung der Alt-JSONs |

Diese Daten sind persönlich und gehören nicht ins Git (`.gitignore`).

## 6. Wichtige Abläufe

- **Verbinden:** `POST /api/quelle/verbinden` `{ athleteId, key }` prüft den Zugang mit `GET /athlete/{id}` und speichert ihn im Vault des Nutzers. `DELETE` löscht den Schlüssel, Daten bleiben.
- **Synchronisieren:** `POST /api/quelle/laden` → `GET /athlete/{id}/activities` in Jahresfenstern (beim ersten Mal ab 2010, danach ab dem letzten Abruf minus 2 Tage), jedes Fenster wird sofort zusammengeführt; danach Leistungswerte aus Athletendaten und Wellness. Falls ein Plan existiert, `POST /api/quelle/plan`: Einheiten der nächsten `LAUFWERK_UPLOAD_DAYS` Tage werden in die Textsyntax von Intervals.icu übersetzt (`- 1km 4:20-4:30/km Pace`, `5x`-Blöcke, Meter als `mtr`) und per `events/bulk?upsert=true` mit `external_id = lw-<nutzer>-<datum>` geschrieben; entfallene Tage per `events/bulk-delete`. Fremde Workouts fasst der Abgleich nie an; löschen kann sie nur der KI-Coach auf ausdrücklichen Wunsch (siehe unten).
- **Aktivitätsdetails:** `GET /api/quelle/aktivitaet?start=<ISO>` → Aktivität über die Startzeit suchen, dann Zusammenfassung, Intervalle, km-Splits (Bewegungszeit) und Zeitreihen aus `/activity/{id}` und `/activity/{id}/streams`.
- **KI-Coach:** Bei bestehender Verbindung bekommt der Coach die Werkzeuge `intervals_calendar`, `intervals_delete` (über `GET/DELETE /api/quelle/kalender`), `intervals_send_plan` und `activity_details`. Löschen nur auf Wunsch des Nutzers; danach sendet das nächste Senden die Laufwerk-Tage neu.
- **Plan erstellen:** Die Oberfläche baut einen Prompt aus Ziel, Zielzeit oder Modus, Lauftagen, Zeitfenstern, Wünschen, Profil, Leistungswerten, 16 Wochen Umfang und den Aktivitäten der letzten 28 Tage und ruft `POST /api/ai` (mode `plan`, JSON) auf. Die KI entscheidet Phasen, Umfang und Einheiten selbst. Geprüft wird nur die Workout-Notation; ungültige Einheiten werden verworfen.
- **Coach:** `POST /api/ai` (mode `coach`) mit System-Prompt `web/prompts/coach.md` plus Wissensbasis-Kontext. Tools im Browser: `get_workouts`, `set_workout`, `remove_workout`, `move_workout`. `save_week_review` legt den Wochenrückblick ab (Dokument `rueckblick-<Montag>` → `Rückblicke/Rückblick <Jahr>-W<nn>.md`); der jüngste ist immer im Kontext. Soll/Ist mit Tempoprüfung für Vorwoche und laufende Woche steht in `Plan.md` (`knowledge.ts`). Bei `claude-cli` werden Tool-Aufrufe über ein JSON-Schema (`--json-schema`) abgebildet.
- **Workout-Notation (DSL):** `WU 15min Z2; 4x(8min Z4, 2min Z1); CD 10min Z1`, Ziele `Z1–Z6`, `RP` (Renntempo) oder `4:30-4:40`. Vollständig in `web/prompts/workout-notation.md`.

## 7. Server-Routen

| Route | Zweck |
|---|---|
| `GET /` | Oberfläche |
| `GET /api/me` | Status: KI aktiv, Intervals.icu verbunden, letzte Syncs |
| `GET/PUT/PATCH/DELETE /api/doc?path=data/users/<uid>/<name>` (nur die eigene `uid`, siehe `/api/me`) | Profil, Plan, Check-ins, Chat, Aktivitäten lesen/schreiben |
| `POST /api/ai` | KI-Aufruf (`mode`: `coach`, `plan`, `general`) |
| `POST /api/import` | CSV/FIT/GPX-Dateien importieren |
| `POST /api/auth/login`, `/logout`, `/einladung` | Anmeldung (nur mit Konten, sonst lokal ohne Login) |
| `POST/DELETE /api/quelle/verbinden` | Intervals.icu verbinden / trennen |
| `GET /api/quelle/status` | Verbindungsstatus (ohne Schlüssel) |
| `POST /api/quelle/laden` | Aktivitäten und Leistungswerte holen |
| `GET/POST /api/quelle/plan` | Vorschau / Plan als Workouts senden |
| `GET /api/quelle/aktivitaet?start=` | Details einer Aktivität |
| `GET/DELETE /api/quelle/kalender` | Intervals.icu-Kalender lesen / Einträge löschen (KI-Coach) |

## 8. Fehlerbehebung

| Symptom | Ursache / Lösung |
|---|---|
| „Intervals.icu lehnt den Zugang ab“ | API-Schlüssel neu erzeugen und in Laufwerk neu verbinden |
| „begrenzt gerade die Anfragen“ (429) | Ratenlimit von Intervals.icu (5000/Tag, 2500/15 min). Wartezeit abwarten, dann erneut |
| Keine oder wenige Aktivitäten | Bei Intervals.icu prüfen, ob die Quelle verbunden ist; „Alte Daten herunterladen“ (Garmin liefert Historie zögerlich). Strava-Aktivitäten gibt die API von Intervals.icu nicht heraus |
| Workouts kommen nicht auf die Uhr | Bei Intervals.icu „Geplante Trainingseinheiten hochladen“ aktivieren; ggf. die Verbindung trennen und neu verbinden |
| Coach/Plan-Button deaktiviert, „Keine KI verbunden“ | `web/.env.local` prüfen; bei `claude-cli`: `claude auth status`, Pfad `CLAUDE_BIN`; bei `codex-cli`: `codex login status`, Pfad `CODEX_BIN` |
| KI-Antwort „Limit erreicht“ | Nutzungslimit des Abos bzw. API-Kontingent |
| Plan enthält weniger Einheiten als erwartet | Einheiten mit ungültiger Workout-Notation wurden verworfen (Hinweis erscheint); Plan neu erstellen |
| Port 3000 belegt | `LAUFWERK_PORT=3001 ./start.sh` |
| Änderungen an `frontend/` sichtbar machen | `cd web && npm run build` (oder `./start.sh`, baut bei Änderungen neu), dann Seite neu laden |
| Keine Detaildaten bei einer Aktivität | nur mit verbundenem Intervals.icu; manuelle Importe haben nur Grundwerte |

## 9. Anpassen

- **Coach-Verhalten:** `web/prompts/coach.md`. Eine eigene Version unter `web/data/shared/prompts/coach.md` hat Vorrang und bleibt bei Updates erhalten.
- **Planer:** Der Prompt steht in `frontend/app.js` (`makePlanAI`), der System-Prompt in `web/prompts/planner.md`.
- **Trainingswissen:** `web/prompts/trainingsplanung.md` (Prinzipien, für Planer und Coach, `{{TRAININGSPLANUNG}}`) und `web/prompts/distanzen.md` (Umfang, Phasen, Schlüsseleinheiten je Distanz, nur Planer, `{{DISTANZEN}}`). Ändert sich das Formular „Ziel festlegen“ (`wizardHtml`), die Feldtabelle in `planner.md` anpassen.
- **Neuer KI-Anbieter:** `web/lib/llm.ts` – `chat()` muss das Anthropic-Blockformat (`text`, `tool_use`) zurückgeben.
- **Berechnungen:** `engine/runengine.js`; Tests unter `engine/test/`.
- Nach Code-Änderungen: `cd web && npm test && npm run build`.

## 10. Regeln für Assistenten

- Zugangsdaten (API-Schlüssel) gibt der Nutzer selbst ein (Terminal bzw. App) – nie im Chat abfragen, nie in Dateien schreiben, die ins Git gehen.
- `web/data/` (enthält die API-Schlüssel der Nutzer) und `web/.env.local` niemals committen oder teilen.
- Vor dem Senden erklären, was passiert (Workouts `LW · …` der nächsten 14 Tage im Intervals.icu-Kalender und auf der Uhr).
- Keine medizinischen Diagnosen; bei Beschwerden ärztliche Abklärung empfehlen.
- Werte unterscheiden: gemessen (Uhr), berechnet (z. B. CTL), geschätzt (z. B. VDOT, Zonen).
