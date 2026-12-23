## Context

Die Oberfläche ist eine Seite, die `web/scripts/build-ui.mjs` aus `frontend/` und `engine/` baut. Etwa 700 deutsche Texte stehen direkt im Code, viele mit eingesetzten Werten.

## Goals / Non-Goals

**Goals:** vollständige englische Fassung, ohne den Quelltext umzubauen; fehlende Übersetzungen fallen vor dem Veröffentlichen auf.

**Non-Goals:** weitere Sprachen, Meilen, Übersetzen von Nutzerdaten (Titel vorhandener Einheiten, Chats, Notizen).

## Decisions

- **Übersetzen beim Bauen.** Der Bau liest die Texte aus dem Syntaxbaum, ersetzt sie nach `frontend/en.json` und schreibt neben `index.html` eine `index.en.html`. Alternative war ein Aufruf `t('…')` an jeder Stelle: 700 Änderungen im Code und Konflikte mit dem Server-Repo. Ersetzen in der laufenden Seite hätte auch Nutzertexte getroffen.
- **Schlüssel ist der deutsche Text** zwischen zwei Tags, Werte als `{0}`, `{1}`. So darf Englisch die Reihenfolge ändern.
- **Texte für die KI** (Werkzeuge, Prompts) bleiben deutsch und sind im Bau als Ausnahme benannt. Die KI bekommt die Anweisung, englisch zu schreiben.
- **Meldungen des Servers** bleiben deutsch und werden in der englischen Seite nach demselben Wörterbuch übersetzt.
- **Sprache steht im Profil** (`language`), leer heißt Systemsprache, erkannt an `Accept-Language`. Ein Wechsel lädt die Seite neu.

## Risks / Trade-offs

- Ein deutscher Text, der zugleich im Code verglichen wird, könnte beim Übersetzen brechen → der App-Test läuft auch auf Englisch.
- KI-Antworten können einzelne deutsche Wörter enthalten → Anweisung steht am Ende des Prompts.
