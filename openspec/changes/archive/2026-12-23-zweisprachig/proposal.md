## Why

Laufwerk gibt es nur auf Deutsch. Die Website hat zwar eine englische Fassung, zeigt dort aber das deutsche Video und deutsche Bilder. Wer kein Deutsch spricht, kann die App nicht benutzen.

## What Changes

- Die App gibt es auf Deutsch und Englisch: Oberfläche, Meldungen, Menü der Desktop-App, Antworten der KI, Beschriftung der Workouts auf der Uhr.
- Einstellungen: Sprache „Systemsprache“, „Deutsch“ oder „English“. Ohne Wahl gilt die Systemsprache.
- Die englische Website zeigt Video und Bilder der englischen App.

## Capabilities

### New Capabilities

- `sprache`: Sprache von App, KI und Website

### Modified Capabilities

Keine.

## Impact

- `frontend/`, `web/scripts/build-ui.mjs`, `web/app/route.ts`, `web/lib/prompts.ts`, `web/lib/intervals.ts`, `desktop/main.js`, `docs/`
- Notizen im Datenordner behalten deutsche Überschriften, damit bestehende Daten lesbar bleiben.
