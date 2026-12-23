## Purpose

Bringt die Desktop-App auf den neuesten Stand, ohne Website und Installation von Hand.

## ADDED Requirements

### Requirement: Nach Updates suchen
Die Desktop-App MUST beim Start und auf Knopfdruck in den Einstellungen prüfen, ob das Release auf GitHub eine höhere Versionsnummer für dieses System hat, und die eigene Version anzeigen. Zum Herunterladen MUST es immer nur die neueste Version geben.

#### Scenario: Neue Version vorhanden
- **GIVEN** installiert ist 1.0.7 und auf GitHub liegt 1.0.8
- **WHEN** Laufwerk startet
- **THEN** meldet es die neue Version, und die Einstellungen zeigen „Auf 1.0.8 aktualisieren“

#### Scenario: Kein Netz
- **WHEN** GitHub nicht erreichbar ist
- **THEN** startet Laufwerk normal; nur die Suche von Hand meldet den Fehler

### Requirement: Aus der App aktualisieren
Auf Knopfdruck MUST die App die Datei laden, ihre Prüfsumme mit der von GitHub vergleichen, sie installieren und neu starten. Nutzerdaten MUST erhalten bleiben. Schlägt ein Schritt fehl, MUST die bisherige Version weiter funktionieren. Ohne Klick MUST NOT installiert werden.

#### Scenario: Aktualisieren
- **WHEN** der Nutzer auf „Auf 1.0.8 aktualisieren“ klickt
- **THEN** sieht er den Fortschritt, und danach startet Laufwerk in der neuen Version mit seinen Daten

#### Scenario: Beschädigte Datei
- **WHEN** die Prüfsumme nicht stimmt
- **THEN** wird nichts installiert und ein Fehler gezeigt

### Requirement: Nur in der Desktop-App
Im Browser und am Handy MUST der Abschnitt fehlen.

#### Scenario: Am Handy
- **WHEN** der Nutzer die Einstellungen am Handy öffnet
- **THEN** gibt es keinen Abschnitt „Version“
