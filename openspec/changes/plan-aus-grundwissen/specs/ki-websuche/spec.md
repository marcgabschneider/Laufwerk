## REMOVED Requirements

### Requirement: Websuche nur bei der Vorlagensuche
**Reason**: Vorlagen werden nicht mehr gesucht.
**Migration**: siehe „Websuche nur im Coach-Chat“.

### Requirement: Nur namhafte Quellen
**Reason**: Es werden keine Vorlagen mehr übernommen.
**Migration**: siehe „Seriöse Quellen im Coach-Chat“.

### Requirement: Anbieter ohne Websuche
**Reason**: Die Regel galt der Vorlagensuche.
**Migration**: siehe „Coach ohne Websuche“.

## MODIFIED Requirements

### Requirement: Websuche je KI-Anbieter
Das System MUST dem Coach die eingebaute Websuche des eingestellten Anbieters bereitstellen: Claude-Abo (Claude Code), Claude API, OpenAI und Gemini.

#### Scenario: Claude-Abo
- **GIVEN** die KI ist das Claude-Abo
- **WHEN** der Nutzer dem Coach eine Frage stellt, die Recherche braucht
- **THEN** kann der Coach im Web suchen und Seiten lesen

#### Scenario: OpenAI oder Gemini
- **GIVEN** die KI ist OpenAI oder Gemini mit gültigem Schlüssel
- **WHEN** der Nutzer dem Coach eine Frage stellt, die Recherche braucht
- **THEN** kann der Coach im Web suchen

## ADDED Requirements

### Requirement: Websuche nur im Coach-Chat
Die Websuche MUST nur im Coach-Chat aktiv sein, nicht beim Erstellen eines Plans.

#### Scenario: Plan erstellen
- **WHEN** der Nutzer einen Plan erstellen lässt
- **THEN** hat die KI keine Websuche

### Requirement: Seriöse Quellen im Coach-Chat
Der Coach MUST angewiesen sein, nur seriöse Quellen zu nutzen, sie zu nennen und fehlende Belege offen zu sagen.

#### Scenario: Recherche zu einer Studie
- **WHEN** der Nutzer nach einer Studie fragt
- **THEN** nennt der Coach die gefundene Quelle oder sagt, dass er nichts Belastbares gefunden hat

### Requirement: Coach ohne Websuche
Hat der eingestellte Anbieter keine Websuche (z. B. lokale Modelle), MUST der Coach ohne Fehler ohne sie antworten.

#### Scenario: Lokales Modell
- **GIVEN** ein lokales Modell ist eingestellt
- **WHEN** der Nutzer dem Coach schreibt
- **THEN** antwortet der Coach ohne Websuche und ohne Fehlermeldung
