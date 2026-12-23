## ADDED Requirements

### Requirement: Krafttraining im Plan
Das Formular MUST anbieten, wie oft pro Woche Krafttraining geplant wird; Voreinstellung ist keines. Wählt der Nutzer eine Zahl, MUST die KI Krafteinheiten passend zu harten und langen Läufen legen und in der Rennwoche weglassen.

#### Scenario: Zweimal pro Woche
- **GIVEN** „Krafttraining pro Woche“ steht auf 2
- **WHEN** der Plan erstellt wird
- **THEN** enthalten die normalen Wochen je zwei Krafteinheiten mit Dauer und Übungen
