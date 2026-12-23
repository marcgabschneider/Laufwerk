## ADDED Requirements

### Requirement: Einheiten aus dem Katalog
Das System MUST für 5 km, 10 km, Halbmarathon und Marathon einen Katalog typischer harter Einheiten mit Phase, Einstieg und Spitze enthalten. Der Planer MUST harte Einheiten und lange Läufe mit Tempo daraus wählen, nach dem Katalog benennen und alle Kerneinheiten der Distanz einplanen, wenn der Plan lang genug ist. Der Tempodauerlauf in Z3 MUST bei jeder Distanz Kerneinheit sein. Ausdrückliche Wünsche MUST vorgehen.

#### Scenario: Zwei Läufer mit derselben Distanz
- **GIVEN** zwei Nutzer planen einen Marathon, einer in 2:50, der andere in 3:45
- **WHEN** beide Pläne erstellt werden
- **THEN** enthalten beide Tempodauerlauf, Marathonblöcke und lange Läufe mit Marathontempo, in unterschiedlicher Länge und Pace

#### Scenario: Entlastungswoche
- **WHEN** eine Woche der Entlastung dient
- **THEN** steht dort höchstens die Einstiegsstufe einer Einheit

#### Scenario: Eigener Wunsch
- **WHEN** der Nutzer eine Einheit will, die nicht im Katalog steht
- **THEN** wird sie so eingeplant
