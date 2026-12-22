# Proposal

## Why

Pläne aus fremden Vorlagen passten schlecht (falsche Zielzeit, zu wenig Umfang, viele kurze Läufe), und die Websuche kostete bei jedem Plan mehrere Minuten. Das nötige Wissen über die üblichen Distanzen ändert sich nicht und kann fest im Projekt liegen. Dieser Change ersetzt `vorlage-eins-zu-eins` und `ki-waehlt-vorlage`, die nicht archiviert wurden.

## What Changes

- Die KI schreibt den Plan selbst aus eingebautem Wissen: wenige Trainingsprinzipien (für Planer und Coach) und Richtwerte für 5 km, 10 km, Halbmarathon und Marathon (nur Planer).
- **BREAKING**: Vorlagenkatalog, Vorlagensuche, 1:1-Übernahme und Voraussetzungsprüfung entfallen. Websuche nutzt nur noch der Coach im Chat.
- Fester mittellanger Lauf unter der Woche ab 4 Lauftagen, lange Läufe abwechselnd locker und mit Tempo.
- Die Engine berechnet den Umfangsrahmen je Woche, sichert einen Ruhetag pro Woche und verhindert zu kurze Läufe.

## Capabilities

### New Capabilities

Keine.

### Modified Capabilities

- `trainingsplan-erstellung`: Plan aus eingebautem Wissen statt aus einer Vorlage, dazu Umfang, Ruhetag und mittellanger Lauf.
- `trainingsplan-vorlagen`: entfällt bis auf den Zielzeit-Vorschlag.
- `ki-websuche`: gilt nur noch für den Coach.

## Impact

- `web/prompts/`: `trainingsplanung.md`, `distanzen.md` (neu), `planner.md`, `coach.md`; `vorlage.md` entfällt
- `frontend/app.js` (`makePlanAI`, `wizardHtml`), `engine/runengine.js` (`trainingBase`, `volumeFrame`, `fillShort`, `ensureRestDay`)
- `web/app/api/ai/route.ts` ohne Websuche beim Planen; `/api/template` und `lib/template.ts` entfallen
- Bestehende Pläne mit gespeicherter Vorlage bleiben lesbar
