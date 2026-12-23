# krafttraining Specification

## Purpose

Plant Krafttraining neben den Läufen, ohne es als Lauf zu behandeln.

## Requirements

### Requirement: Krafttraining planen
Der Nutzer MUST Krafteinheiten mit Titel, Dauer, Übungen und Datum selbst anlegen, ändern und löschen können, mit und ohne Trainingsplan. Auch der Coach MUST das können. Eine Krafteinheit MUST am selben Tag wie ein Lauf stehen können.

#### Scenario: Im Kalender anlegen
- **WHEN** der Nutzer im Kalender „Krafttraining“ wählt, Titel, Dauer und Übungen einträgt und speichert
- **THEN** steht die Einheit am gewählten Tag im Kalender

#### Scenario: Durch den Coach
- **GIVEN** am Dienstag ist ein Lauf geplant
- **WHEN** der Nutzer den Coach um Krafttraining am Dienstag bittet
- **THEN** stehen Lauf und Krafttraining an diesem Tag

### Requirement: Krafttraining ist kein Lauf
Krafttraining MUST NOT zu Laufkilometern oder Lauftagen zählen und MUST NOT als Workout an Intervals.icu oder die Uhr gesendet werden.

#### Scenario: Plan senden
- **GIVEN** morgen stehen ein Lauf und eine Krafteinheit an
- **WHEN** die nächsten Tage an Intervals.icu gesendet werden
- **THEN** geht nur der Lauf hinaus
