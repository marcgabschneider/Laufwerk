# trainingsplan-erstellung Specification

## Purpose

Erstellt aus einer Vorlage (oder ohne Vorlage frei) einen pace-basierten Trainingsplan, der zu Zeitraum, Wochenplan und Wünschen des Nutzers passt, und hält ihn beim Umplanen an der Vorlage.

## Requirements

### Requirement: Vorlage als Grundlage übernehmen
Reicht die Zeit bis zum Rennen für die ganze Vorlage, MUST die KI deren Wochen 1:1 übernehmen (Einheiten, Umfänge, Paces) und nur Tage verschieben, wo Wochenplan und Wünsche des Nutzers es verlangen.

#### Scenario: Plan aus Vorlage
- **GIVEN** eine 12-Wochen-Vorlage und genau 12 Wochen bis zum Rennen
- **WHEN** der Plan erstellt wird
- **THEN** entsprechen Einheiten und Wochenumfänge der Vorlage, abgesehen von Verschiebungen auf andere Wochentage

#### Scenario: Plan zeigt seine Vorlage
- **WHEN** ein Plan aus einer Vorlage erstellt wurde
- **THEN** zeigt der Plan Name und Link der Vorlage

### Requirement: Pace-basierte Einheiten
Alle Einheiten MUST über Pace bzw. Zonen der Pace definiert sein, nicht über Herzfrequenz. Nennt die Vorlage Paces, MUST der Plan diese Paces übernehmen; HF-Angaben der Vorlage entfallen.

#### Scenario: Vorlage mit Pace und HF
- **GIVEN** die Vorlage nennt für einen Lauf 4:35 min/km und 80–85 % HFmax
- **WHEN** der Plan erstellt wird
- **THEN** hat die Einheit das Pace-Ziel 4:35 min/km und kein HF-Ziel, auch im Workout auf der Uhr

### Requirement: An den Wochenplan anpassen
Die KI MUST die Einheiten auf die Lauftage und Zeitfenster des Nutzers legen und seine Wünsche (z. B. Urlaub, feste Termine) umsetzen.

#### Scenario: Lauftag nicht verfügbar
- **GIVEN** die Vorlage hat dienstags einen langen Lauf und der Nutzer hat dienstags keine Zeit
- **WHEN** der Plan erstellt wird
- **THEN** liegt die Einheit an einem anderen passenden Tag derselben Woche

### Requirement: Mehr Zeit als die Vorlage
Sind bis zum Rennen mehr Wochen als die Vorlage hat, MUST der Plan vor der Vorlage einen ruhigen Aufbau haben, der beim aktuellen Wochenschnitt des Nutzers beginnt und den Umfang langsam bis zur ersten Vorlagenwoche steigert.

#### Scenario: 16 Wochen bei 12-Wochen-Vorlage
- **GIVEN** 16 Wochen bis zum Rennen, eine 12-Wochen-Vorlage und ein Wochenschnitt von 45 km
- **WHEN** der Plan erstellt wird
- **THEN** beginnen die ersten 4 Wochen bei etwa 45 km und steigern sich gleichmäßig in Richtung des Umfangs der ersten Vorlagenwoche; danach folgt die Vorlage

### Requirement: Weniger Zeit als die Vorlage
Sind bis zum Rennen weniger Wochen als die Vorlage hat, MUST die KI die passenden letzten Vorlagenwochen als Orientierung bekommen und den Plan frei gestalten (Umfang, Paces und Einheiten nach Form und verbleibender Zeit).

#### Scenario: 3 Wochen bei 12-Wochen-Vorlage
- **GIVEN** 3 Wochen bis zum Rennen und eine 12-Wochen-Vorlage
- **WHEN** der Plan erstellt wird
- **THEN** bekommt die KI die Vorlagenwochen 10 bis 12 als Orientierung und erstellt die 3 Wochen frei

### Requirement: Umplanen auf Basis der Vorlage
Coach und spätere Umplanungen MUST die gespeicherte Vorlage kennen und Änderungen oder alternative Workouts aus ihr ableiten.

#### Scenario: Einheit tauschen
- **GIVEN** ein Plan aus einer Vorlage
- **WHEN** der Nutzer den Coach bittet, eine Intervalleinheit zu ersetzen
- **THEN** schlägt der Coach eine Alternative vor, die zum Zweck und Tempo der Vorlage passt

### Requirement: Freie Erstellung ohne Vorlage
Findet das System keine Vorlage, MUST der Planer den Plan wie bisher frei erstellen, ebenfalls pace-basiert.

#### Scenario: Keine Vorlage gefunden
- **WHEN** weder Katalog noch Websuche eine Vorlage liefern
- **THEN** erstellt die KI den Plan frei, und der Plan zeigt keine Vorlage an
