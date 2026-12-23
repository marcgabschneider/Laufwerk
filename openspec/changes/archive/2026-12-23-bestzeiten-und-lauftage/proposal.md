# Proposal

## Why

Mit Intervals.icu kommen keine Garmin-Wettkampfprognosen mehr an. Laufwerk schätzt Schwellentempo, Zonen und Prognosen deshalb selbst aus Bestleistungen. Die automatische Schätzung aus Aktivitäten ignorierte echte Bestzeiten (ein einzelner schneller 10er galt als möglicher GPS-Ausreißer), und der Nutzer konnte das nicht korrigieren. Außerdem stand die Zahl der Lauftage für neue Konten fest auf 5, obwohl „Automatisch“ möglich ist.

## What Changes

- Laufwerk erkennt aus den Aktivitäten neue Bestzeiten über 5 km, 10 km, Halbmarathon und Marathon und schlägt sie auf der Startseite vor: übernehmen, anpassen (Strecke und Zeit) oder verwerfen.
- Übernommene oder selbst eingetragene Bestzeiten bestimmen allein Schwellentempo, Zonen und Prognosen. Die automatische Schätzung greift nur, solange es keine gibt.
- Neue Konten starten mit „Automatisch“ bei den Lauftagen pro Woche.

## Capabilities

### New Capabilities
- `bestzeiten`: Erkennen, Vorschlagen, Übernehmen, Anpassen und Verwerfen von Bestzeiten über Standardstrecken und ihre Rolle als Grundlage der Leistungswerte.

### Modified Capabilities
- `trainingsplan-erstellung`: neue Anforderung zur Voreinstellung der Lauftage.

## Impact

- `engine/runengine.js`: `pbCandidates`, `computeState` (eigene Bestzeiten statt Schätzung)
- `frontend/app.js`: Karte „Neue Bestzeit erkannt“, Quelle „bestätigt“ in der Bestleistungstabelle, `DEFAULT_PROFILE.daysPerWeek = null`
- `web/lib/activities.ts` (Standardprofil), `web/lib/knowledge.ts` (Quelle im KI-Kontext)
- Profil im Vault bekommt `efforts[].act` und `pbDismissed`
