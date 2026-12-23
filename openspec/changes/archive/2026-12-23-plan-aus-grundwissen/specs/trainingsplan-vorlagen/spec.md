## REMOVED Requirements

### Requirement: Vorlage aus dem Katalog
**Reason**: Der Plan entsteht aus eingebautem Trainingswissen.
**Migration**: keine; bestehende Pläne bleiben nutzbar.

### Requirement: Vorlage über die Websuche
**Reason**: Die Suche dauerte lange und lieferte unpassende Pläne.
**Migration**: keine.

### Requirement: Voraussetzungen prüfen
**Reason**: Ohne Vorlage gibt es keine Voraussetzungen; den Einstieg bestimmt der Umfangsrahmen.
**Migration**: keine.

### Requirement: Gewählte Vorlage lokal speichern
**Reason**: Neue Pläne haben keine Vorlage.
**Migration**: Eine schon gespeicherte `Vorlage.md` bleibt für den Coach lesbar, bis ein neuer Plan erstellt wird.

## MODIFIED Requirements

### Requirement: Zielzeit-Vorschlag
Gibt der Nutzer keine Zielzeit an, MUST die KI vor der Planerstellung eine realistische Zielzeit vorschlagen, begründet mit den Wochen bis zum Rennen und der aktuellen Form (z. B. Schwellentempo, Prognose). Der Nutzer MUST den Vorschlag annehmen oder eine eigene Zielzeit eingeben; erst dann wird der Plan erstellt.

#### Scenario: Keine Zielzeit angegeben
- **GIVEN** das Ziel ist 10 km in 12 Wochen ohne Zielzeit
- **WHEN** der Nutzer einen Plan erstellen lässt
- **THEN** zeigt das System einen begründeten Vorschlag und fragt nach Zustimmung

#### Scenario: Vorschlag abgelehnt
- **WHEN** der Nutzer den Vorschlag ablehnt
- **THEN** erstellt das System noch keinen Plan, und der Nutzer gibt eine eigene Zielzeit ein
