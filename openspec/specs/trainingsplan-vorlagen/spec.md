# trainingsplan-vorlagen Specification

## Purpose

Findet für ein Laufziel einen bewährten Trainingsplan als Vorlage, prüft, ob der Nutzer dessen Voraussetzungen erfüllt, und hält die gewählte Vorlage lokal fest.

## Requirements

### Requirement: Vorlage aus dem Katalog
Für 10 km, Halbmarathon und Marathon MUST das System zuerst im festen Katalog der laufszene.de-Pläne die Vorlage wählen, deren Zielzeit am besten zur Zielzeit des Nutzers passt.

#### Scenario: Zielzeit liegt zwischen zwei Plänen
- **GIVEN** das Ziel ist Halbmarathon in 1:27:00
- **WHEN** der Nutzer einen Plan erstellen lässt
- **THEN** wählt das System den Katalogplan mit der nächstliegenden Zielzeit (hier 1:25)

#### Scenario: Bestätigter Vorschlag zwischen zwei Plänen
- **GIVEN** der Nutzer hat die vorgeschlagene Zielzeit 41:10 für 10 km angenommen
- **WHEN** die Vorlage gewählt wird
- **THEN** wählt das System den Katalogplan 10 km in 42 min

#### Scenario: Seite nicht erreichbar
- **WHEN** die Katalogseite nicht geladen werden kann
- **THEN** fällt das System auf die Websuche zurück, sonst auf die freie Planerstellung, und teilt dem Nutzer das kurz mit

### Requirement: Zielzeit-Vorschlag
Gibt der Nutzer keine Zielzeit an, MUST die KI vor der Planerstellung eine realistische Zielzeit vorschlagen, begründet mit den Wochen bis zum Rennen und der aktuellen Form (z. B. Schwellentempo, Prognose). Der Nutzer MUST den Vorschlag annehmen oder eine eigene Zielzeit eingeben; erst dann wird die Vorlage gewählt.

#### Scenario: Keine Zielzeit angegeben
- **GIVEN** das Ziel ist 10 km in 12 Wochen ohne Zielzeit
- **WHEN** der Nutzer einen Plan erstellen lässt
- **THEN** zeigt das System einen Vorschlag wie „Bei 12 Wochen bis zum Rennen und deinem Schwellentempo von 3:54/km wären 36:30 realistisch. Möchtest du das angehen?“ und fragt nach Zustimmung

#### Scenario: Vorschlag abgelehnt
- **WHEN** der Nutzer den Vorschlag ablehnt
- **THEN** erstellt das System noch keinen Plan, und der Nutzer gibt eine eigene Zielzeit ein

### Requirement: Vorlage über die Websuche
Passt kein Katalogplan (z. B. andere Distanz oder Zielzeit außerhalb des Katalogs), MUST das System die Websuche der eingestellten KI nutzen, um einen Plan einer namhaften Quelle zu finden. Ohne Websuche oder ohne Treffer erstellt das System den Plan frei.

#### Scenario: Distanz nicht im Katalog
- **GIVEN** das Ziel ist 5 km und die KI hat Websuche
- **WHEN** der Nutzer einen Plan erstellen lässt
- **THEN** sucht die KI einen 5-km-Plan einer namhaften Quelle und nennt dessen Quelle

#### Scenario: KI ohne Websuche
- **GIVEN** das Ziel ist 5 km und ein lokales Modell ist eingestellt
- **WHEN** der Nutzer einen Plan erstellen lässt
- **THEN** erstellt das System den Plan frei, ohne Vorlage

### Requirement: Voraussetzungen prüfen
Nennt eine Vorlage Voraussetzungen (Leistung, Wochenumfang, Anzahl Einheiten), MUST das System sie vor dem Erstellen mit dem aktuellen Stand des Nutzers vergleichen. Den Vergleich rechnet das System selbst, nicht die KI. Nur eine nicht erfüllte Leistungs-Voraussetzung führt zu einer Rückfrage. Fehlen Umfang oder Einheiten, MUST die KI den Plan daran anpassen (Umfang ab dem aktuellen Schnitt steigern, Einheiten auf die Lauftage verteilen), ohne Rückfrage.

#### Scenario: Voraussetzungen erfüllt
- **GIVEN** die Vorlage setzt 10 km in 38:00 voraus und die Prognose des Nutzers ist 36:54
- **WHEN** die Vorlage gewählt ist
- **THEN** erstellt das System den Plan ohne Rückfrage

#### Scenario: Leistung nicht erfüllt
- **GIVEN** die Vorlage setzt 10 km in 38:00 voraus und die Prognose des Nutzers ist 41:10
- **WHEN** die Vorlage gewählt ist
- **THEN** zeigt das System die nicht erfüllte Voraussetzung neben dem aktuellen Wert und fragt, ob der Nutzer diesen Plan trotzdem will

#### Scenario: Umfang nicht erfüllt
- **GIVEN** die Vorlage setzt 80–90 km pro Woche voraus, der Nutzer läuft im Schnitt 45 km und erfüllt die Leistung
- **WHEN** die Vorlage gewählt ist
- **THEN** erstellt das System den Plan ohne Rückfrage, und die KI passt die Umfänge an den Schnitt von 45 km an

#### Scenario: Nutzer lehnt ab
- **WHEN** der Nutzer die Rückfrage verneint
- **THEN** erstellt das System keinen Plan und der Nutzer kann Zielzeit oder Ziel ändern

### Requirement: Gewählte Vorlage lokal speichern
Das System MUST die gewählte Vorlage mit Inhalt, Quelle, URL und Abrufdatum lokal beim Nutzer speichern, solange der Plan besteht. Inhalte fremder Seiten MUST NOT ins Repository gelangen.

#### Scenario: Plan aus Vorlage erstellt
- **WHEN** ein Plan aus einer Vorlage erstellt wurde
- **THEN** liegt die Vorlage lokal vor und ist ohne Internet für Coach und Umplanung nutzbar

#### Scenario: Plan wird gelöscht
- **WHEN** der Nutzer den Plan löscht oder einen neuen erstellt
- **THEN** ersetzt bzw. entfernt das System die gespeicherte Vorlage
