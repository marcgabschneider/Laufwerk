# chatfenster Specification

## Purpose

Regelt Größe, Darstellung und Ausgabe des Chats mit dem Coach.

## Requirements

### Requirement: Chatfenster in drei Größen
Das Chatfenster MUST sich groß machen und minimieren lassen. Minimiert MUST nur das Logo der gewählten KI zu sehen sein; ein Klick darauf öffnet den Chat wieder an der Seite. Minimiert MUST auch nach einem Neustart gelten.

#### Scenario: Minimiert
- **WHEN** der Nutzer den Chat minimiert und mit der Maus auf das Logo zeigt
- **THEN** nutzt die Seite die ganze Breite und das Logo hüpft kurz nach oben und wird größer

#### Scenario: Groß
- **WHEN** der Nutzer den Chat groß macht und dann einen anderen Bereich öffnet
- **THEN** rückt der Chat wieder an die Seite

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

### Requirement: Modell und Denkstufe
Der Nutzer MUST im Chat Modell und Denkstufe der verbundenen KI wählen können, soweit sie das anbietet. Die Wahl MUST auch für Trainingspläne gelten und gespeichert bleiben.

#### Scenario: Anderes Modell
- **WHEN** der Nutzer im Chat ein anderes Modell wählt
- **THEN** antwortet die KI ab der nächsten Nachricht damit, auch nach einem Neustart
