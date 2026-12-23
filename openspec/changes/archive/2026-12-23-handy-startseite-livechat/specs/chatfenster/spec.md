## ADDED Requirements

### Requirement: Formatierte Antworten
Der Chat MUST Überschriften, Listen, Tabellen, Hervorhebungen, Zitate, Code und Links aus Markdown formatiert anzeigen. HTML in Antworten MUST NOT ausgeführt werden.

#### Scenario: Tabelle
- **WHEN** der Coach mit einer Markdown-Tabelle antwortet
- **THEN** sieht der Nutzer eine Tabelle ohne Trennzeichen

### Requirement: Antwort beim Schreiben
Mit Claude Code MUST der Text der Antwort erscheinen, während er entsteht. Gedanken und Suchschritte MUST NOT gezeigt werden. Bei anderen Anbietern darf die Antwort am Stück erscheinen.

#### Scenario: Lange Antwort
- **GIVEN** die KI ist Claude Code
- **WHEN** der Coach eine lange Antwort schreibt
- **THEN** liest der Nutzer den Anfang, bevor die Antwort fertig ist
