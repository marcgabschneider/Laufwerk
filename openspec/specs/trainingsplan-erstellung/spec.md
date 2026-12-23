# trainingsplan-erstellung Specification

## Purpose

Erstellt aus eingebautem Trainingswissen und den Daten des Nutzers einen pace-basierten Trainingsplan, der zu Ziel, Zeitraum, Wochenplan und Wünschen passt.

## Requirements

### Requirement: Plan aus eingebautem Trainingswissen
Die KI MUST den Plan selbst schreiben, aus den im Projekt liegenden Trainingsprinzipien, den Richtwerten der Distanz und den Daten des Nutzers. Das Wissen MUST für 5 km, 10 km, Halbmarathon und Marathon vollständig vorliegen: Spitzenumfang nach Zielzeit, Phasen, Schlüsseleinheiten, langer Lauf und Taper.

#### Scenario: Marathon in 2:50
- **GIVEN** das Ziel ist ein Marathon in 2:50 und die Wochen reichen für den Aufbau
- **WHEN** der Plan erstellt wird
- **THEN** orientiert sich der Spitzenumfang an 100–130 km pro Woche, ohne dass eine Internetsuche stattfindet

### Requirement: Umfang vom aktuellen Stand aus steigern
Das System MUST je Woche eine Obergrenze aus dem bisherigen Training berechnen und der KI vorgeben. Einheiten MUST NOT kürzer als die berechnete Mindestlänge sein (8 km, bei kleinem Umfang weniger), außer ein Wunsch verlangt es.

#### Scenario: Wenig Umfang zuletzt
- **GIVEN** der Nutzer lief zuletzt 37 km pro Woche und früher 69 km
- **WHEN** der Plan erstellt wird
- **THEN** beginnt der Rahmen bei etwa 46 km und steigt mit Entlastungswochen an

### Requirement: Ruhetag
Jede Woche des Plans MUST mindestens einen Tag ohne Lauf haben, außer der Nutzer hat 7 Lauftage gewählt.

#### Scenario: KI plant sieben Läufe
- **GIVEN** „Automatisch“ bei den Lauftagen
- **WHEN** die KI für eine Woche sieben Läufe schreibt
- **THEN** streicht das System den kürzesten lockeren Lauf und verlängert andere lockere Läufe

### Requirement: Mittellanger Lauf und Wechsel der langen Läufe
Der Planer MUST ab 4 Lauftagen einen mittellangen Lauf unter der Woche vorsehen und nach der Grundlagenphase lange Läufe zwischen locker und mit Tempo abwechseln.

#### Scenario: Aufbauphase
- **GIVEN** ein Plan mit 6 Lauftagen
- **WHEN** zwei normale Wochen der Aufbauphase aufeinander folgen
- **THEN** hat jede einen mittellangen Lauf, und nur einer der beiden langen Läufe enthält Tempo

### Requirement: Umplanen auf Basis des Plans
Der Coach MUST Änderungen aus dem bestehenden Plan und denselben Trainingsprinzipien ableiten wie der Planer.

#### Scenario: Einheit tauschen
- **WHEN** der Nutzer den Coach bittet, eine Intervalleinheit zu ersetzen
- **THEN** schlägt der Coach eine Einheit mit gleichem Zweck und Tempo vor

### Requirement: Einheiten nach Pace
Alle Einheiten MUST über Pace bzw. Zonen der Pace definiert sein, nicht über Herzfrequenz.

#### Scenario: Einheit auf der Uhr
- **WHEN** eine Einheit des Plans an die Uhr gesendet wird
- **THEN** hat sie ein Pace-Ziel und kein HF-Ziel

### Requirement: Lauftage und Zeitfenster einhalten
Die KI MUST die Einheiten auf die Lauftage und Zeitfenster des Nutzers legen und seine Wünsche (z. B. Urlaub, feste Termine, weitere Rennen) umsetzen.

#### Scenario: Tag ohne Zeit
- **GIVEN** der Nutzer hat dienstags „Keine“ Zeit
- **WHEN** der Plan erstellt wird
- **THEN** liegt dienstags kein Lauf

### Requirement: Lauftage automatisch als Voreinstellung
Neue Profile MUST bei „Lauftage pro Woche“ mit „Automatisch“ starten. Dann MUST die KI die Zahl der Lauftage selbst festlegen. Eine vom Nutzer gewählte Zahl MUST erhalten bleiben.

#### Scenario: Neues Konto
- **WHEN** ein Nutzer ohne Profil seinen ersten Plan erstellt
- **THEN** steht „Automatisch“ und die KI bekommt „nicht festgelegt – du entscheidest“

### Requirement: Zielzeit-Vorschlag
Gibt der Nutzer keine Zielzeit an, MUST die KI vor der Planerstellung eine realistische Zielzeit vorschlagen, begründet mit den Wochen bis zum Rennen und der aktuellen Form (z. B. Schwellentempo, Prognose). Der Nutzer MUST den Vorschlag annehmen oder eine eigene Zielzeit eingeben; erst dann wird der Plan erstellt.

#### Scenario: Keine Zielzeit angegeben
- **GIVEN** das Ziel ist 10 km in 12 Wochen ohne Zielzeit
- **WHEN** der Nutzer einen Plan erstellen lässt
- **THEN** zeigt das System einen begründeten Vorschlag und fragt nach Zustimmung

#### Scenario: Vorschlag abgelehnt
- **WHEN** der Nutzer den Vorschlag ablehnt
- **THEN** erstellt das System noch keinen Plan, und der Nutzer gibt eine eigene Zielzeit ein
