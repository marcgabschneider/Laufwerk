# bestzeiten Specification

## Purpose

Erkennt neue Bestzeiten in den Läufen und macht sie zur Grundlage von Zonen und Prognosen.

## Requirements

### Requirement: Neue Bestzeiten vorschlagen
Das System MUST für 5 km, 10 km, Halbmarathon und Marathon den schnellsten Lauf finden, dessen gemessene Strecke 1 % kürzer bis 5 % länger als die Standardstrecke ist. Ist er schneller als jede gespeicherte und jede verworfene Bestzeit dieser Strecke, MUST das System ihn auf der Startseite als neue Bestzeit vorschlagen, mit Datum, Name und gemessener Strecke.

#### Scenario: Schneller Lauf nach dem Synchronisieren
- **GIVEN** für 10 km ist 41:14 gespeichert
- **WHEN** ein Lauf über 10,1 km in 37:36 synchronisiert wird
- **THEN** zeigt die Startseite „Neue Bestzeit erkannt: 10 km in 37:36“

#### Scenario: Kein schnellerer Lauf
- **WHEN** kein Lauf schneller ist als die gespeicherte Bestzeit
- **THEN** erscheint für diese Strecke kein Vorschlag

### Requirement: Vorschlag übernehmen, anpassen oder verwerfen
Der Nutzer MUST jeden Vorschlag übernehmen, mit geänderter Strecke, Zeit und geändertem Datum übernehmen oder verwerfen können. Ein übernommener Lauf MUST nicht erneut vorgeschlagen werden, auch wenn die angepasste Zeit langsamer ist. Nach dem Verwerfen MUST für diese Strecke nur noch ein schnellerer Lauf vorgeschlagen werden.

#### Scenario: Zeit angepasst
- **WHEN** der Nutzer 37:36 auf 37:50 korrigiert und speichert
- **THEN** ist 37:50 gespeichert und derselbe Lauf wird nicht wieder vorgeschlagen

#### Scenario: Datum angepasst
- **WHEN** der Nutzer beim Anpassen ein anderes Datum einträgt und speichert
- **THEN** steht die Bestzeit mit diesem Datum bei den Bestleistungen, und derselbe Lauf wird nicht wieder vorgeschlagen

#### Scenario: Verworfen
- **WHEN** der Nutzer den Vorschlag 37:36 verwirft
- **THEN** wird für 10 km nur ein Lauf schneller als 37:36 vorgeschlagen, nicht der nächstlangsamere

### Requirement: Bestzeiten als Grundlage der Leistungswerte
Gibt es übernommene oder selbst eingetragene Bestzeiten, MUST das System Schwellentempo, Zonen und Prognosen allein daraus berechnen. Nur ohne solche Bestzeiten MUST es die automatische Schätzung aus Aktivitäten verwenden.

#### Scenario: Eigene Bestzeit vorhanden
- **GIVEN** eine übernommene 10-km-Bestzeit
- **THEN** fließen automatisch geschätzte Leistungen nicht in die Berechnung ein
