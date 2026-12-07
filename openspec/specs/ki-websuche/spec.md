# ki-websuche Specification

## Purpose

Gibt der KI beim Erstellen von Plänen Zugriff auf das Internet über die eingebaute Websuche des eingestellten Anbieters, damit sie Vorlagen außerhalb des Katalogs finden und lesen kann.

## Requirements

### Requirement: Websuche je KI-Anbieter
Das System MUST der KI beim Suchen einer Vorlage die eingebaute Websuche und den Seitenabruf des eingestellten Anbieters bereitstellen: Claude-Abo (Claude Code), Claude API, OpenAI und Gemini.

#### Scenario: Claude-Abo
- **GIVEN** die KI ist das Claude-Abo
- **WHEN** eine Vorlage gesucht wird
- **THEN** kann die KI im Web suchen und Seiten lesen

#### Scenario: OpenAI oder Gemini
- **GIVEN** die KI ist OpenAI oder Gemini mit gültigem Schlüssel
- **WHEN** eine Vorlage gesucht wird
- **THEN** kann die KI im Web suchen und Seiten lesen

### Requirement: Websuche nur bei der Vorlagensuche
Die Websuche MUST nur bei der Suche einer Vorlage aktiv sein, nicht im Coach-Chat oder bei anderen KI-Aufrufen.

#### Scenario: Coach-Chat
- **WHEN** der Nutzer im Coach-Chat schreibt
- **THEN** hat die KI keine Websuche

### Requirement: Nur namhafte Quellen
Die KI MUST Vorlagen nur von namhaften, seriösen Lauf-Quellen übernehmen und die verwendete Quelle mit URL zurückgeben.

#### Scenario: Quelle angeben
- **WHEN** die KI eine Vorlage im Web gefunden hat
- **THEN** liefert sie den Plan zusammen mit Quelle und URL

### Requirement: Anbieter ohne Websuche
Hat der eingestellte Anbieter keine Websuche (z. B. lokale Modelle) oder ist sie nicht freigeschaltet, MUST das System ohne Fehler weiterarbeiten: Katalog nutzen, sonst frei erstellen.

#### Scenario: Lokales Modell
- **GIVEN** ein lokales Modell ist eingestellt
- **WHEN** eine Vorlage außerhalb des Katalogs gesucht würde
- **THEN** erstellt das System den Plan frei ohne Fehlermeldung

#### Scenario: Websuche beim Anbieter gesperrt
- **GIVEN** die Claude API ist eingestellt, aber die Websuche ist in der Console nicht freigegeben
- **WHEN** eine Vorlage gesucht wird
- **THEN** erstellt das System den Plan frei und meldet kurz, dass keine Websuche verfügbar war
