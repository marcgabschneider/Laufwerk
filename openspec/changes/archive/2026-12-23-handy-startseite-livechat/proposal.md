## Why

Laufwerk soll auch am Handy nutzbar sein. Außerdem zeigte die Startseite nach dem Lauf weiter das geplante Workout, das Datum blieb nach Mitternacht stehen, und der Chat zeigte rohe Markdown-Zeichen erst nach langer Wartezeit.

## What Changes

- Zugriff vom eigenen Handy über das private Tailscale-Netz (`npm run handy`), als Testversion
- Zwei offene Geräte überschreiben sich nicht mehr
- Startseite zeigt den erledigten Lauf mit Werten und Strecke
- Der Tag wechselt ohne Neustart
- Chat zeigt Markdown an, Antworten von Claude erscheinen beim Schreiben

## Capabilities

### New Capabilities
- `handy-zugriff`: Nutzung vom eigenen Handy und mit mehreren offenen Geräten
- `startseite`: Anzeige des heutigen Tages

### Modified Capabilities
- `nutzer-konten`: Zugriff über das eigene Tailscale-Konto ist erlaubt
- `chatfenster`: Formatierung und Live-Ausgabe

## Impact

`web/proxy.ts`, `web/scripts/handy.mjs`, `web/app/api/doc`, `web/app/api/ai`, `web/lib/llm.ts`, `web/lib/intervals.ts`, `frontend/app.js`. Nachträglich beschrieben, schon umgesetzt in Commit `00b1067`.
