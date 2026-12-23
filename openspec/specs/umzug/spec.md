# umzug Specification

## Purpose

Überträgt ein ganzes Laufwerk als Datei auf ein anderes Gerät.

## Requirements

### Requirement: Laufwerk auf ein anderes Gerät übertragen
Der Nutzer MUST sein ganzes Laufwerk als Datei speichern und auf einem anderen Gerät übernehmen können: Profil, Plan, Einheiten, Aktivitäten, Check-ins, Chats und Rückblicke. Das MUST in beide Richtungen gehen. Alle Daten bleiben sonst lokal.

#### Scenario: Exakte Übertragung
- **WHEN** der Nutzer die Datei auf einem anderen Gerät übernimmt
- **THEN** zeigt es dieselben Daten wie das erste

#### Scenario: Erster Start
- **GIVEN** ein neues Gerät
- **WHEN** der Nutzer auf dem Startbildschirm die Umzugsdatei wählt
- **THEN** ist alles übernommen, und der Startbildschirm fragt nur noch nach den fehlenden Verbindungen

### Requirement: Sicherer Umzug
Die Datei MUST NOT Zugangsdaten enthalten. Eine fremde oder beschädigte Datei MUST NOT etwas ändern. Vor dem Ersetzen vorhandener Daten MUST Laufwerk fragen und den alten Stand aufheben. Schon gesendete Workouts MUST NOT doppelt im Kalender erscheinen.

#### Scenario: Beschädigte Datei
- **WHEN** der Nutzer eine Datei wählt, die keine Umzugsdatei ist
- **THEN** meldet Laufwerk das, und alles bleibt wie vorher
