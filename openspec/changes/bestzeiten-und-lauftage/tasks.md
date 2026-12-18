## 1. Bestzeiten

- [x] 1.1 `pbCandidates` in der Engine: schnellster Lauf je Standardstrecke (−1 % bis +5 %), Schwelle aus gespeicherten und verworfenen Bestzeiten, schon übernommene Läufe ausgeschlossen; Test in `engine.test.mjs`
- [x] 1.2 `computeState`: eigene Bestzeiten ersetzen die automatische Schätzung; Test
- [x] 1.3 Startseite: Karte „Neue Bestzeit erkannt“ mit Übernehmen, Anpassen (Strecke, Zeit) und Verwerfen; Profil speichert `efforts[].act` und `pbDismissed`
- [x] 1.4 Bestleistungstabelle und KI-Kontext zeigen die Quelle „bestätigt“; bestätigte Einträge lassen sich löschen

## 2. Lauftage

- [x] 2.1 Standardprofil im Frontend und Server mit `daysPerWeek: null` („Automatisch“)

## 3. Abnahme

- [x] 3.1 `npm test` und `openspec validate` bestehen
