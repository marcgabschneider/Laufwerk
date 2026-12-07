# Design

## Context

- Ein Plan entsteht heute in einem einzigen KI-Aufruf: `makePlanAI` (`frontend/app.js`) schickt Ziel, Athletendaten und Kalender, die KI antwortet mit dem ganzen Plan als JSON. Es gibt keine Tools und keine Vorlage.
- KI-Aufrufe laufen über `/api/ai` und `web/lib/llm.ts` mit drei Adaptern: `claude-cli` (Claude-Abo, startet `claude -p` mit `--tools ''`, also ohne eingebaute Tools), `anthropic` (Messages API) und `openai` (Chat Completions, auch für Gemini, OpenRouter und lokale Modelle über OpenAI-kompatible Endpunkte).
- Die laufszene.de-Pläne sind HTML-Tabellen, eine pro Woche, mit Tag, Länge, Zeit, Pace und Intensität (%HFmax). Die Tabellen sind unregelmäßig: zusammengefasste Wochen („Woche 1 und 2“), fehlende Zellen, Freitext dazwischen. Vor den Tabellen steht die Voraussetzung („10 km in 38:00 min, 80 bis 90 km Woche in 6 Trainingseinheiten“).
- Die Workout-Notation kann feste Paces (`RUN 18km 4:35`, `8x(1000m 3:35, 3min Z1)`). Daraus entstehen auf der Uhr Pace-Ziele.

## Goals / Non-Goals

**Goals:**
- Vorlage einmal in eine saubere, maschinenlesbare Form bringen und diese Form speichern, damit Anpassen, Prüfen und Umplanen nicht jedes Mal die Webseite brauchen.
- Die Prüfung der Voraussetzungen ist feste Logik in Laufwerk, nachvollziehbar und testbar.
- Websuche je Anbieter mit möglichst wenig neuem Code.

**Non-Goals:**
- Kein eigener Such-Dienst und kein eigener Web-Crawler. Freie Suche gibt es nur über die Anbieter.
- Kein vollständiger Gemini-Adapter. Gemini wird nur für den Websuche-Schritt nativ angesprochen.
- Keine Websuche für lokale Modelle.
- Keine endgültige Datenablage; siehe Offene Fragen.

## Decisions

### 1. Drei Schritte statt eines Aufrufs

```
  Ziel, Zielzeit, Form
         |
         v
  [1] Vorlage finden + lesen   Katalog -> Seite laden -> KI wandelt in Vorlagen-JSON
         |                     (kein Katalogtreffer: KI mit Websuche)
         v
  [2] Voraussetzungen prüfen   feste Logik in Laufwerk; nicht erfüllt -> Rückfrage
         |
         v
  [3] Plan anpassen            bisheriger Planer-Aufruf + Vorlage + Wochen-Zuordnung
```

Die Rückfrage zu den Voraussetzungen muss zwischen Finden und Erstellen liegen, und die Vorlage wird unabhängig vom Plan gespeichert. Ein einziger Aufruf kann beides nicht.
*Alternative:* alles in einem Aufruf, die KI fragt selbst nach. Verworfen: Die KI rechnet den Vergleich nicht verlässlich, und ein Abbruch würde den ganzen Plan-Aufruf verwerfen.

### 2. Vorlage-Format: die KI liest die Seite, Laufwerk prüft das Ergebnis

Schritt 1 gibt der KI den Seitentext (HTML auf Tabellenzeilen und Absätze reduziert). Die KI antwortet mit:

```
{ "title", "source", "url", "distance", "targetTime",
  "prerequisites": { "raceDistance", "raceTime", "weeklyKmMin", "weeklyKmMax", "sessionsPerWeek" },
  "notes": "Erklärungen der Seite, z. B. Fahrtspiel",
  "weeks": [ { "index", "days": [ { "dow", "title", "dsl", "notes" } ] } ] }
```

Zusammengefasste Wochen („Woche 1 und 2“) werden einzeln ausgegeben. Die Einheiten stehen in der Workout-Notation mit den Paces der Vorlage. Laufwerk prüft danach jede DSL mit `validateDsl`, prüft die Wochennummern auf Lücken und prüft die Voraussetzungen auf plausible Werte. Ist das Ergebnis ungültig, gibt es einen zweiten Versuch mit Fehlerhinweis, danach die freie Erstellung.
*Alternative:* eigener HTML-Parser für laufszene. Verworfen: Die Tabellen sind zu unregelmäßig, und jede Änderung der Seite würde ihn brechen. Eine KI liest die Seite robuster, und das nur einmal pro Vorlage.

### 3. Katalog im Code, Inhalte nur lokal

Der Katalog ist eine kleine Liste im Code: Distanz, Zielzeit, URL. Das sind nur die Adressen der 22 Pläne, keine Inhalte. Gewählt wird der Plan mit der nächstliegenden Zielzeit. Ohne Zielzeit schlägt die KI vorher eine Zielzeit vor (Wochen bis zum Rennen, aktuelle Form); der Nutzer nimmt sie an oder gibt eine eigene ein. Eine neue Server-Route lädt die Seite und gibt den reduzierten Text zurück.
Gelesene Vorlagen werden pro URL im Datenordner zwischengespeichert. Ein zweiter Plan mit derselben Vorlage braucht dann weder Seitenabruf noch Umwandlung.

### 4. Websuche: ein Schalter `web` je Adapter

`ChatReq` bekommt `web?: boolean`. `/api/ai` setzt ihn nur im neuen Modus `template` (Schritt 1 ohne Katalogtreffer). Jeder Adapter setzt ihn auf seine Art um:

| Adapter | Umsetzung |
|---|---|
| `claude-cli` | `--tools WebSearch,WebFetch` statt `--tools ''` |
| `anthropic` | Server-Tools `web_search` und `web_fetch` in `tools`; Antwort `pause_turn` -> Anfrage fortsetzen |
| `openai` bei api.openai.com | dieser eine Aufruf über die Responses API mit Tool `web_search` |
| `openai` bei generativelanguage.googleapis.com (Gemini) | dieser eine Aufruf über die native Gemini-API mit Tool `google_search`, gleicher Schlüssel |
| `openai` bei anderen Endpunkten (lokal, OpenRouter) | keine Websuche -> `web` wird ignoriert, Ergebnis „keine Vorlage“ |

Der Websuche-Aufruf hat keine eigenen Client-Tools. Die Sonderwege für OpenAI und Gemini brauchen deshalb nur Text rein, Text raus und keinen Tool-Kreislauf. Tool-Versionen und Modellnamen werden bei der Umsetzung gegen die aktuelle Doku geprüft.
*Alternative:* eigenes Web-Tool in Laufwerk für alle Anbieter. Verworfen (Gespräch vom 2026-12-06): Freie Suche bräuchte einen Such-Dienst mit Schlüssel, und die Anbieter bringen Suche schon mit.

### 5. Voraussetzungen: feste Regeln

Laufwerk vergleicht:
- **Leistung:** Prognose für `raceDistance` (Garmin bzw. `predictRace`) gegen `raceTime`. Erfüllt, wenn die Prognose gleich schnell oder schneller ist.
- **Umfang:** der höhere Wert aus 4- und 12-Wochen-Schnitt gegen `weeklyKmMin`. Eine Entlastungswoche soll die Prüfung nicht kippen.
- **Einheiten:** Lauftage aus dem Profil gegen `sessionsPerWeek`, nur wenn Lauftage festgelegt sind.

Nur eine nicht erfüllte Leistung erscheint als Rückfrage im Plan-Assistenten mit Soll- und Ist-Wert. Fehlende Umfänge oder Einheiten gehen als Anpassungsauftrag in den Planer-Prompt (Gespräch vom 2026-12-06: der Nutzer soll nicht vor einem Plan gewarnt werden, den die KI ihm selbst vorgeschlagen hat). „Trotzdem erstellen“ führt zu Schritt 3, „Abbrechen“ zurück zum Assistenten.

### 6. Wochen zuordnen: Laufwerk rechnet vor, die KI entscheidet

Laufwerk berechnet aus Kalender (N Wochen) und Vorlage (T Wochen) den Vorschlag: bei N > T zuerst N−T Aufbauwochen ab dem aktuellen Wochenschnitt, bei N < T Einstieg in Vorlagenwoche T−N+1. Bei N ≥ T übernimmt die KI die Vorlage nach dem Aufbau 1:1. Bei N < T gehen nur die letzten T−N+1… Vorlagenwochen als Orientierung an die KI, und sie gestaltet frei (Gespräch vom 2026-12-06: ein Plan mit 5 von 20 Wochen, frei aus der Vorlage abgeleitet, passte gut).

### 7. Ablage und Coach

- Gewählte Vorlage: neues Dokument `vorlage` (Datei `web/data/vorlage.json`) über `/api/doc`, wie `plan`. Der Plan bekommt `template: { title, source, url }`.
- Wissensbasis: neue Datei `knowledge/vorlage.md` (Titel, Quelle, Voraussetzungen, alle Wochen kompakt). Sie ist im Coach-Modus fest eingebunden, so wie heute `plan.md`.
- `coach.md` bekommt einen Absatz: Umplanungen und alternative Workouts leitet der Coach aus der Vorlage ab und behält ihre Paces bei.

## Risks / Trade-offs

- [Die KI liest eine Vorlage falsch, z. B. fehlende Woche oder falsche Pace] → Prüfung nach Entscheidung 2. Die Vorlage wird mit Link im Plan angezeigt, damit der Nutzer vergleichen kann.
- [laufszene ändert Seiten oder Adressen] → Seitenabruf mit Fehler fällt auf die Websuche zurück. Der Katalog ist eine kurze Liste und schnell anzupassen.
- [Mehr KI-Aufrufe, Planerstellung dauert länger] → Vorlagen-Cache pro URL. Der Fortschritt im Assistenten nennt den aktuellen Schritt.
- [Websuche beim Anbieter gesperrt oder kostet extra] → Fehler beim Websuche-Aufruf heißt „keine Vorlage“, nicht Abbruch. Kurzer Hinweis an den Nutzer.
- [Rechte an fremden Plänen] → Inhalte nur zur Laufzeit geladen und im lokalen Datenordner gespeichert; `web/data/` ist in `.gitignore`.
- [Paces der Vorlage passen nicht zur Form, wenn der Nutzer die Rückfrage bestätigt] → gewollt; der Nutzer hat bewusst zugestimmt.

## Migration Plan

Keine Datenmigration. Bestehende Pläne ohne `template` funktionieren unverändert, Coach und Wissensbasis behandeln „keine Vorlage“ wie bisher. Rückbau: Modus `template` und Vorlagen-Schritt entfernen; der Planer fällt auf die freie Erstellung zurück.

## Open Questions

- Ablage von `vorlage.json` und Vorlagen-Cache: Die geplante Nutzer-Datenbank kann den Ort ändern. Bis dahin liegen beide im Datenordner wie die übrigen Dokumente.
