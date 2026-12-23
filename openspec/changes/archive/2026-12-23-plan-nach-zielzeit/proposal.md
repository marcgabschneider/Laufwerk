## Why

Pläne fallen zu vorsichtig aus: Der Umfang hängt vor allem an den letzten vier Wochen und wird der KI als Obergrenze genannt. Ein ehrgeiziges Ziel bekommt so einen Plan, der nicht zum Ziel führt. Die Hinweise zur Verpflegung sind gut und sollen bleiben.

## What Changes

- Der Umfang je Woche richtet sich nach dem Spitzenumfang, den die Zielzeit braucht. Er ist Vorgabe, keine Obergrenze.
- Der Einstieg berücksichtigt auch die letzten 12 Wochen und den besten Block des letzten halben Jahres.
- Ist das Ziel sehr ehrgeizig, nennt Laufwerk vorher einmal die Gründe in Zahlen. Nach der Bestätigung wird der Plan entsprechend anspruchsvoll, ohne die Zielzeit abzuschwächen.
- Bleibt eine Woche der KI unter ihrem eigenen Wochenziel, verlängert Laufwerk die lockeren Läufe.
- Verpflegung wird für lange Läufe und Rennen fest empfohlen, nicht nur beim Marathon.

## Capabilities

### New Capabilities

### Modified Capabilities
- `trainingsplan-erstellung`: Umfang nach Zielzeit, Rückfrage bei ehrgeizigen Zielen, Verpflegung

## Impact

`engine/runengine.js` (Spitzenumfang, Rahmen, Angleichen), `frontend/app.js` (Planerstellung), `web/prompts/planner.md`, `distanzen.md`, `trainingsplanung.md`, Tests.
