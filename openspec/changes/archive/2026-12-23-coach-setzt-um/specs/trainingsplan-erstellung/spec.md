## ADDED Requirements

### Requirement: Plan aus dem Chat erstellen
Der Coach MUST einen vollständigen Trainingsplan erstellen können, nach denselben Regeln wie das Formular. Fehlen Distanz oder Renndatum, MUST er danach fragen.

#### Scenario: Plan im Chat
- **WHEN** der Nutzer schreibt „Erstell mir einen Plan für einen Halbmarathon am 18. April in 1:28“
- **THEN** steht danach der vollständige Plan im Plan-Tab

#### Scenario: Ehrgeiziges Ziel im Chat
- **GIVEN** das Ziel ist sehr ehrgeizig
- **WHEN** der Coach den Plan erstellen will
- **THEN** nennt er einmal die Gründe und fragt nach
- **WHEN** der Nutzer bestätigt
- **THEN** wird der Plan anspruchsvoll für diese Zielzeit erstellt
