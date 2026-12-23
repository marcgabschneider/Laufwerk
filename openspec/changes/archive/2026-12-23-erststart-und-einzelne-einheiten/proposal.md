# Proposal

## Why

Der Coach konnte Einheiten nur ändern, wenn ein Trainingsplan vorhanden war. Beim ersten Start fragte ein Popup nach der KI, noch bevor das Fenster zu sehen war; später ließ sich in den Einstellungen keine KI mehr hinzufügen. Das Lesen aus Intervals.icu brach bei jeder kurzen Störung ab, holte spät gelieferte oder korrigierte Läufe nie nach und lief nur auf Knopfdruck.

## What Changes

- Der Coach legt einzelne Einheiten an, ändert, verschiebt und löscht sie, auch ohne Trainingsplan. Sie stehen im Kalender und gehen an die Uhr.
- Einmaliger Startbildschirm mit drei Schritten: KI, Intervals.icu, Profil. Danach eine kurze Überleitung zur normalen Oberfläche.
- ChatGPT, Claude und neu Gemini, jeweils mit Anmeldung im Browser. Auswahl auch in den Einstellungen, Laufwerk geht auch ohne KI.
- Abrufe aus Intervals.icu werden bei Störungen wiederholt, prüfen immer die ganze Historie, übernehmen Korrekturen und laufen beim Öffnen von selbst.
- Das Chatfenster lässt sich groß machen und auf das Logo der KI minimieren.
- Entfällt: Popup, eigenes Einrichtungsfenster und KI-Menü der Desktop-App.

## Capabilities

### New Capabilities
- `erststart`: Startbildschirm und Auswahl der KI.
- `einzelne-einheiten`: Einheiten ohne Trainingsplan.
- `intervals-abruf`: zuverlässiges Lesen aus Intervals.icu.
- `chatfenster`: Größe des Chatfensters.

### Modified Capabilities

## Impact

- `web/lib/ki.ts`, `web/app/api/ki`, `web/lib/llm.ts`, `web/lib/intervals.ts`, `web/lib/vault.ts` (`Einzelne Einheiten.md`), `web/lib/knowledge.ts`
- `engine/runengine.js` (`mergeActivities`), `frontend/app.js`, `frontend/app.html`, `desktop/main.js`
- Neu im Datenordner: `shared/ki.json`; `profile.start` im Profil
