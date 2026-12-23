## Context

Windows: NSIS-Installer ohne Zertifikat. Mac: DMG, nur ad hoc signiert. Beide liegen unter „Releases“.

## Goals / Non-Goals

**Goals:** ein Knopf, gleiche Release-Dateien wie bisher.
**Non-Goals:** Installation ohne Zustimmung; Updates für Laufwerk aus dem Quellcode (`git pull`).

## Decisions

- **Eigener kleiner Updater statt `electron-updater`.** Dessen Mac-Teil verlangt eine [signierte App](https://www.electron.build/docs/features/auto-update), also ein bezahltes Apple-Konto, und braucht zusätzliche Release-Dateien. Der eigene Weg kommt mit den vorhandenen Dateien aus.
- **Quelle:** neuestes Release über die GitHub-API. Die Datei wird mit der dort genannten SHA-256-Summe verglichen; ohne passende Summe keine Installation.
- **Windows:** Installer still starten (`--updated /S --force-run`, wie electron-updater) und Laufwerk beenden.
- **Mac:** App aus dem DMG neben die alte kopieren, Signatur prüfen, nach dem Beenden tauschen, alte bei einem Fehler zurückholen, neu starten.
- **Brücke:** `preload.js` gibt der Seite genau drei Funktionen. Aufrufe zählen nur von der eigenen Seite. Im Browser und am Handy fehlt der Abschnitt.

## Risks / Trade-offs

- macOS kann das Ersetzen einer App verbieten („App-Verwaltung“) → alte App bleibt, DMG öffnet sich.
- Die Versionsnummer muss mit jedem Release steigen. Ein neu gebautes Release mit gleicher Nummer wird nicht als Update erkannt.
