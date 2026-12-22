## ADDED Requirements

### Requirement: Chatfenster in drei Größen
Das Chatfenster MUST sich groß machen und minimieren lassen. Minimiert MUST nur das Logo der gewählten KI zu sehen sein; ein Klick darauf öffnet den Chat wieder an der Seite. Minimiert MUST auch nach einem Neustart gelten.

#### Scenario: Minimiert
- **WHEN** der Nutzer den Chat minimiert und mit der Maus auf das Logo zeigt
- **THEN** nutzt die Seite die ganze Breite und das Logo hüpft kurz nach oben und wird größer

#### Scenario: Groß
- **WHEN** der Nutzer den Chat groß macht und dann einen anderen Bereich öffnet
- **THEN** rückt der Chat wieder an die Seite
