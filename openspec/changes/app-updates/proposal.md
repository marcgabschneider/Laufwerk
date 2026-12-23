## Why

Für jede neue Version müssen Nutzer die Website öffnen, die Datei laden und neu installieren.

## What Changes

- Die Desktop-App prüft beim Start und auf Knopfdruck, ob es auf GitHub eine neuere Version gibt.
- In den Einstellungen lädt ein Knopf sie, prüft die Datei, installiert sie und startet Laufwerk neu. Die Daten bleiben.
- Klappt der Austausch nicht, bleibt die alte Version, und Laufwerk öffnet am Mac das geladene Installationspaket.

## Capabilities

### New Capabilities
- `app-updates`: Aktualisieren der Desktop-App aus der App heraus

### Modified Capabilities

## Impact

`desktop/main.js`, neues `desktop/preload.js`, `desktop/package.json`, `frontend/app.js`, `desktop/test/`, Workflow und Release-Text. Version 0.1.0 hat den Knopf noch nicht und braucht ein letztes Mal die Installation von Hand.
