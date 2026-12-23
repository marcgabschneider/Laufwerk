## Why

Der Coach widerspricht Wünschen zu oft und setzt sie auch nach mehrfacher Bestätigung nicht sauber um. Außerdem kann er nur einzelne Einheiten ändern. Ganze Wochen oder „erhöhe den Umfang des ganzen Plans“ gehen nicht, und neue Pläne nur über das Formular.

## What Changes

- Der Coach nennt Bedenken höchstens einmal. Besteht der Nutzer auf dem Wunsch, setzt er ihn vollständig um.
- Neue Werkzeuge: Umfang über Wochen oder den ganzen Plan ändern, Wochen oder den ganzen Plan nach Wunsch umbauen, einen Plan aus dem Chat erstellen.
- Laufwerk meldet dem Coach nach jeder Änderung die echten Wochenkilometer, damit er das Ergebnis prüft statt es zu behaupten.
- Im Plan-Tab gibt es „Mit Coach anpassen“ für den ganzen Plan und für jede Woche.

## Capabilities

### New Capabilities
- `coach-aenderungen`: Wie der Coach Wünsche umsetzt und was er ändern kann

### Modified Capabilities
- `trainingsplan-erstellung`: Planerstellung auch aus dem Chat

## Impact

`frontend/app.js`, `web/prompts/coach.md`, `trainingsplanung.md`, `web/lib/claude-shim.js` (mehr Werkzeugrunden), `web/lib/vault.ts` (Wochenübersicht im Kontext), `desktop/test/start.mjs`.
