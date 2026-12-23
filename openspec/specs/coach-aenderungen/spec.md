# coach-aenderungen Specification

## Purpose

Legt fest, wie der Coach Änderungswünsche behandelt und was er am Plan ändern kann.

## Requirements

### Requirement: Kritisch hinterfragen, dann umsetzen
Der Coach MUST auf Unstimmigkeiten hinweisen und auf Nachfragen und Gründe des Nutzers ehrlich eingehen, dasselbe Argument aber MUST NOT wiederholen. Wiederholt oder bestätigt der Nutzer den Wunsch, MUST der Coach ihn ohne weiteren Einwand vollständig umsetzen. Eindeutige, unbedenkliche Wünsche MUST er sofort umsetzen. Ausgenommen sind nur akute Warnzeichen wie Brustschmerz, Atemnot, Schwindel oder Fieber.

#### Scenario: Nutzer besteht darauf
- **GIVEN** der Coach hat von drei harten Einheiten in einer Woche abgeraten
- **WHEN** der Nutzer schreibt, dass er es trotzdem will
- **THEN** stehen die drei harten Einheiten im Plan, ohne neuen Einwand

#### Scenario: Nutzer diskutiert
- **GIVEN** der Coach hat von drei harten Einheiten in einer Woche abgeraten
- **WHEN** der Nutzer nachfragt oder Gründe nennt, ohne sich festzulegen
- **THEN** geht der Coach kritisch darauf ein, ohne sein Argument zu wiederholen, und der Plan bleibt noch unverändert

### Requirement: Ganze Wochen und ganzer Plan
Der Coach MUST einzelne Einheiten, ganze Wochen und den ganzen Plan ändern können, auch den Umfang um einen Prozentwert. Vergangene Tage MUST unverändert bleiben. Nach der Änderung MUST der Coach die tatsächlichen Wochenumfänge kennen und nennen, was sich geändert hat.

#### Scenario: Umfang des ganzen Plans
- **WHEN** der Nutzer schreibt „erhöhe das Volumen des ganzen Plans um 10 %“
- **THEN** haben alle kommenden Trainingswochen vor der Rennwoche etwa 10 % mehr Kilometer, die harten Einheiten bleiben

#### Scenario: Eine Woche umbauen
- **WHEN** der Nutzer für Woche 5 nur vier Lauftage möchte
- **THEN** ändert sich nur Woche 5

#### Scenario: Unvollständige Antwort
- **WHEN** die KI den Umbau nicht vollständig liefert
- **THEN** bleibt der Plan, wie er war, und der Coach sagt das

#### Scenario: Rückgängig
- **WHEN** der Nutzer „Änderungen des Coaches rückgängig machen“ wählt
- **THEN** ist der Plan wieder wie vor der letzten Antwort

### Requirement: Mit Coach anpassen
Der Plan-Tab MUST bei vorhandenem Plan einen Knopf „Mit Coach anpassen“ zeigen, der typische Wünsche anbietet und den Chat mit dem gewählten Wunsch öffnet. Jede kommende Woche MUST einen eigenen Knopf dafür haben.

#### Scenario: Woche anpassen
- **WHEN** der Nutzer bei Woche 5 auf „Anpassen“ klickt
- **THEN** öffnet sich der Chat, und die Eingabe nennt Woche 5 mit Datum
