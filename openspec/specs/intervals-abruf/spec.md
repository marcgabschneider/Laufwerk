# intervals-abruf Specification

## Purpose

Sorgt dafür, dass Läufe von Intervals.icu zuverlässig, vollständig und aktuell ankommen.

## Requirements

### Requirement: Störungen beim Lesen überstehen
Das System MUST lesende Anfragen an Intervals.icu bei Netzfehlern, Serverfehlern, unvollständigen Antworten und kurzen Sperren wiederholen. Schreibende Anfragen MUST es nicht wiederholen. Eine Sperrseite von Cloudflare MUST nicht als falscher Schlüssel gemeldet werden.

#### Scenario: Kurzer Ausfall
- **WHEN** Intervals.icu zweimal mit einem Serverfehler und dann richtig antwortet
- **THEN** ist der Abruf vollständig und der Nutzer sieht keinen Fehler

#### Scenario: Ein Jahr fehlt
- **WHEN** ein Jahr der Historie auch nach Wiederholung nicht lesbar ist
- **THEN** werden die übrigen Jahre gespeichert und der Abruf als unvollständig gemeldet

### Requirement: Vollständig und aktuell
Jeder Abruf MUST die ganze Historie prüfen, nachgelieferte Läufe ergänzen und in Intervals.icu korrigierte Werte übernehmen. Das System MUST beim Öffnen und bei der Rückkehr zum Fenster von selbst abrufen, höchstens alle 15 Minuten.

#### Scenario: Korrigierter Lauf
- **WHEN** ein gespeicherter Lauf in Intervals.icu umbenannt oder als Wettkampf markiert wird
- **THEN** zeigt Laufwerk nach dem nächsten Abruf die neuen Werte und den Lauf nur einmal
