# startseite Specification

## Purpose

Zeigt den heutigen Tag: vor dem Lauf die geplante Einheit, danach den erledigten Lauf, dazu alles andere, was heute gemacht wurde.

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

### Requirement: Andere Aktivitäten
Radfahrten, Schwimmen und anderes Training von heute MUST die Startseite zusätzlich zeigen, jede Aktivität so wie den Lauf: Sportart, Name, Strecke, Zeit, Ø Tempo in km/h, Ø Puls, Ø Kadenz, Ø Leistung und Anstieg, soweit vorhanden, und mit GPS-Daten die Strecke. Sie MUST NOT den geplanten oder erledigten Lauf ersetzen.

#### Scenario: Radfahrt vor dem Lauf
- **WHEN** heute eine Radfahrt übernommen wurde und der geplante Lauf noch aussteht
- **THEN** zeigt die Startseite den geplanten Lauf und darunter die Radfahrt

### Requirement: Training ansehen und besprechen
Der Nutzer MUST von dort die Detailansicht jeder Aktivität öffnen und von der Startseite wie aus der Detailansicht (also für jeden Tag des Kalenders) einen Chat mit dem Coach beginnen können, in dem alle Aktivitäten dieses Tages, gleich welcher Sportart, schon genannt sind.

#### Scenario: Mit Coach besprechen
- **WHEN** der Nutzer „Mit Coach besprechen“ wählt
- **THEN** öffnet sich ein Chat mit Datum und Werten des Laufs, und der Nutzer kann direkt schreiben

#### Scenario: Tag mit Rad und Lauf
- **WHEN** der Nutzer eine Aktivität eines Tages bespricht, an dem er gelaufen und Rad gefahren ist
- **THEN** nennt die erste Nachricht beide mit ihren Werten

### Requirement: Tageswechsel
Bleibt Laufwerk über Mitternacht offen, MUST es ohne Neustart auf den neuen Tag umstellen. Eingaben, die gerade gemacht werden, MUST es nicht unterbrechen.

#### Scenario: Am nächsten Morgen
- **WHEN** der Nutzer das seit gestern offene Laufwerk ansieht
- **THEN** zeigen Startseite und Kalender den heutigen Tag
