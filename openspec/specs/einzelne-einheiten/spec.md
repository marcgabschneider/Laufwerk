# einzelne-einheiten Specification

## Purpose

Erlaubt geplante Einheiten auch ohne Trainingsplan oder außerhalb davon.

## Requirements

### Requirement: Einheiten ohne Trainingsplan
Der Coach MUST einzelne Einheiten anlegen, ändern, verschieben und löschen können, auch wenn kein Trainingsplan vorhanden ist oder das Datum außerhalb des Plans liegt. Die Einheiten MUST im Kalender stehen und wie Planeinheiten an Intervals.icu gesendet werden.

#### Scenario: Anlegen ohne Plan
- **GIVEN** kein Trainingsplan
- **WHEN** der Nutzer den Coach um einen lockeren Lauf übermorgen bittet
- **THEN** steht der Lauf im Kalender und geht beim nächsten Senden an Intervals.icu

#### Scenario: Löschen
- **WHEN** der Coach diese Einheit löscht
- **THEN** verschwindet sie aus dem Kalender und beim nächsten Senden aus Intervals.icu

#### Scenario: Neuer Plan
- **WHEN** ein Plan erstellt wird und im Zeitraum schon einzelne Einheiten stehen
- **THEN** berücksichtigt die Planung diese Einheiten
