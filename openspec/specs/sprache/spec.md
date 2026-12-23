# sprache Specification

## Purpose

TBD - created by archiving change zweisprachig. Update Purpose after archive.

## Requirements

### Requirement: Sprache der App
Laufwerk MUST auf Deutsch und Englisch verfügbar sein, mit Oberfläche, Meldungen, Datums- und Zahlenformat und dem Menü der Desktop-App. Ohne Auswahl MUST die Systemsprache gelten: Deutsch bei deutschem System, sonst Englisch. In den Einstellungen MUST der Nutzer Systemsprache, Deutsch oder Englisch wählen können; die Wahl MUST gespeichert werden und Vorrang haben. Texte des Nutzers MUST NOT übersetzt werden.

#### Scenario: Erster Start auf einem englischen System
- **GIVEN** ein System mit englischer Sprache und keine Auswahl in den Einstellungen
- **WHEN** der Nutzer Laufwerk öffnet
- **THEN** erscheint schon der Startbildschirm auf Englisch

#### Scenario: Auswahl geht vor
- **GIVEN** ein deutsches System
- **WHEN** der Nutzer in den Einstellungen „English“ wählt
- **THEN** ist die App sofort und nach jedem Neustart englisch

#### Scenario: Neue Texte ohne Übersetzung
- **WHEN** ein neuer deutscher Text ohne englische Fassung in die Oberfläche kommt
- **THEN** schlägt ein Test fehl und nennt ihn

### Requirement: Sprache von KI und Uhr
Coach und Planung MUST in der Sprache der App schreiben: Antworten, Titel, Notizen und Zusammenfassungen. Die Schritte der Workouts auf der Uhr MUST in derselben Sprache beschriftet sein.

#### Scenario: Coach auf Englisch
- **GIVEN** die App ist englisch
- **WHEN** der Nutzer den Coach etwas fragt
- **THEN** antwortet er auf Englisch

#### Scenario: Workout auf Englisch
- **GIVEN** die App ist englisch
- **WHEN** Laufwerk eine Einheit mit Einlaufen sendet
- **THEN** heißt der Schritt „Warm-up“

### Requirement: Zweisprachige Website
Die Website MUST vollständig auf Deutsch und Englisch verfügbar sein. Video und Bilder MUST die App in der gewählten Sprache zeigen.

#### Scenario: Englische Website
- **WHEN** ein Besucher auf Englisch umschaltet
- **THEN** sind Texte, Video und Bilder englisch
