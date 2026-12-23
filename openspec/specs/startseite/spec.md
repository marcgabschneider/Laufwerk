# startseite Specification

## Purpose

Zeigt den heutigen Tag: vor dem Lauf die geplante Einheit, danach den erledigten Lauf.

## Requirements

### Requirement: Erledigter Lauf
Gibt es heute einen Lauf, MUST die Startseite statt der geplanten Einheit dessen Werte zeigen: Distanz, Zeit, Ø Pace und, soweit vorhanden, Ø Puls, Ø Kadenz und Anstieg. Mit GPS-Daten MUST sie die Strecke als Linie zeigen, dahinter blass und grau die Karte; ebenso MUST die Workout-Ansicht sie zeigen. Ohne Karte (offline) MUST die Linie bleiben. Kartenstücke MUST der Server von Laufwerk holen, nur für den gezeigten Ausschnitt und mit der Angabe „© OpenStreetMap“. Koordinaten MUST NOT an die KI gehen.

#### Scenario: Geplanter Lauf erledigt
- **WHEN** der heutige Lauf übernommen wurde
- **THEN** zeigt die Startseite seine Werte und die Strecke statt der geplanten Schritte

#### Scenario: Laufband
- **WHEN** der Lauf keine GPS-Daten hat
- **THEN** fehlt nur die Linie

#### Scenario: Mehrere Läufe
- **WHEN** es heute mehrere Läufe gibt
- **THEN** zeigt die Startseite den längsten und nennt Anzahl und Gesamtstrecke

### Requirement: Lauf ansehen und besprechen
Der Nutzer MUST von dort die Detailansicht öffnen und einen Chat mit dem Coach beginnen können, in dem dieser Lauf schon genannt ist.

#### Scenario: Mit Coach besprechen
- **WHEN** der Nutzer „Mit Coach besprechen“ wählt
- **THEN** öffnet sich ein Chat mit Datum und Werten des Laufs, und der Nutzer kann direkt schreiben

### Requirement: Tageswechsel
Bleibt Laufwerk über Mitternacht offen, MUST es ohne Neustart auf den neuen Tag umstellen. Eingaben, die gerade gemacht werden, MUST es nicht unterbrechen.

#### Scenario: Am nächsten Morgen
- **WHEN** der Nutzer das seit gestern offene Laufwerk ansieht
- **THEN** zeigen Startseite und Kalender den heutigen Tag
