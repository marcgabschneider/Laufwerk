# erststart Specification

## Purpose

Führt beim ersten Start durch die Einrichtung von KI, Intervals.icu und Profil.

## Requirements

### Requirement: Startbildschirm in drei Schritten
Solange noch nichts eingerichtet ist, MUST das System statt der normalen Oberfläche einen Startbildschirm mit drei gleich breiten Schritten zeigen: KI, Intervals.icu, Profil. Nur der aktuelle Schritt MUST bedienbar sein, spätere sind ausgegraut. Nach dem letzten Schritt MUST der Startbildschirm nicht wieder erscheinen.

#### Scenario: Erster Start
- **WHEN** Laufwerk mit leerem Datenordner geöffnet wird
- **THEN** ist Schritt 1 aktiv, Schritt 2 und 3 sind ausgegraut und die normale Oberfläche ist verdeckt

#### Scenario: Registrierung bei Intervals.icu
- **WHEN** Schritt 1 abgeschlossen oder übersprungen wird
- **THEN** wird Schritt 2 aktiv und die Registrierungsseite von Intervals.icu öffnet sich im Browser

#### Scenario: Fertig
- **WHEN** der Nutzer Schritt 3 abschließt
- **THEN** folgt nach einer kurzen Animation die normale Oberfläche, auch bei jedem weiteren Start

### Requirement: KI wählen
Der Nutzer MUST beim ersten Start und in den Einstellungen ChatGPT, Claude oder Gemini wählen können oder Laufwerk ohne KI nutzen. Das System MUST das offizielle Programm des Anbieters bei Bedarf installieren und die Anmeldung im Browser öffnen. Es MUST die KI erst nach geprüfter Anmeldung übernehmen und bei Fehlern den Weg von Hand nennen.

#### Scenario: Nachträglich verbinden
- **GIVEN** Laufwerk läuft ohne KI
- **WHEN** der Nutzer in den Einstellungen Claude wählt und sich anmeldet
- **THEN** ist der Coach ohne Neustart nutzbar

#### Scenario: Anmeldung abgebrochen
- **WHEN** die Anmeldung scheitert oder abgebrochen wird
- **THEN** bleibt die bisherige Auswahl bestehen
