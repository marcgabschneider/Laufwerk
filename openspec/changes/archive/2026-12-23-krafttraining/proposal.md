## Why

Laufwerk plant nur Läufe. Krafttraining gehört für viele zum Plan, darf aber nicht als Laufeinheit auf der Uhr landen.

## What Changes

- Krafttraining kann geplant werden: im Plan, durch den Coach und von Hand im Kalender.
- Es steht zusätzlich zum Lauf am selben Tag oder allein an einem lauffreien Tag und zählt nicht zu den Laufkilometern.
- Es wird nicht an Intervals.icu oder die Uhr gesendet, sondern steht nur im Kalender von Laufwerk.

## Capabilities

### New Capabilities
- `krafttraining`: Krafteinheiten planen, anzeigen, ändern und löschen

### Modified Capabilities
- `trainingsplan-erstellung`: Krafttraining pro Woche als Vorgabe im Formular

## Impact

`frontend/app.js`, `frontend/app.html`, `web/lib/vault.ts`, `web/lib/store.ts`, `web/lib/rag.ts`, `web/lib/claude-shim.js`, Prompts, Tests. Weitere Sportarten und die Uhr bleiben außen vor.
