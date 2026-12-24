# datenquelle-intervals Specification

## Purpose

Verbindet Laufwerk mit Intervals.icu: Läufe und Leistungswerte lesen, geplante Einheiten als Workouts für die Uhr schreiben.

## Requirements

### Requirement: Intervals.icu verbinden
Der Nutzer MUST im Frontend seinen API-Schlüssel von Intervals.icu eintragen können (Athleten-ID `0`, nicht abgefragt). Das System MUST die Angaben vor dem Speichern mit einer Testabfrage prüfen. Der Schlüssel MUST nur im Vault des Nutzers liegen, MUST nicht in Logs oder Antworten an den Browser erscheinen. Das Frontend MUST erklären, wie man Konto, Quellenverbindung und Schlüssel bei Intervals.icu anlegt.

#### Scenario: Gültiger Schlüssel
- **GIVEN** ein Nutzer ohne Verbindung
- **WHEN** er einen gültigen Schlüssel einträgt und bestätigt
- **THEN** ist die Verbindung gespeichert und der Button wechselt von „Verbinden“ zu „Synchronisieren“, ohne dass die Seite neu geladen werden muss

#### Scenario: Ungültiger Schlüssel
- **WHEN** Intervals.icu mit 401 oder 403 antwortet
- **THEN** wird nichts gespeichert und der Nutzer sieht eine verständliche Fehlermeldung

#### Scenario: Trennen
- **WHEN** der Nutzer die Verbindung trennt
- **THEN** wird der Schlüssel gelöscht, und bereits übernommene Aktivitäten bleiben erhalten

### Requirement: Aktivitäten lesen
Das System MUST Aktivitäten des Nutzers über die Intervals.icu-API laden und als Läufe in den Vault übernehmen, ohne vorhandene Einträge zu verdoppeln. Den Umfang jedes Abrufs regelt die Fähigkeit `intervals-abruf`. Aktivitäten ohne Daten (leere Strava-Platzhalter) MUST übersprungen werden.

#### Scenario: Erste Synchronisierung
- **GIVEN** Intervals.icu enthält 40 Aktivitäten
- **WHEN** der Nutzer synchronisiert
- **THEN** erscheinen 40 Aktivitäten in Übersicht und Kalender

#### Scenario: Wiederholte Synchronisierung
- **WHEN** er erneut synchronisiert, ohne dass es neue Aktivitäten gibt
- **THEN** ändert sich nichts und es entstehen keine Duplikate

#### Scenario: Teilweise Fehler
- **WHEN** der Abruf nach einem Teil der Aktivitäten scheitert
- **THEN** bleiben die bis dahin übernommenen Aktivitäten erhalten und die Meldung nennt den Fehler

### Requirement: Aktivitätsdetails und Leistungswerte
Bei Klick auf eine Aktivität MUST das System Runden, km-Splits und Kurven (Puls, Pace, Höhe, soweit vorhanden) von Intervals.icu laden. Schwellen, Max-HF, Ruhe-HF und VO₂max MUST aus den Athletendaten von Intervals.icu übernommen werden, wo vorhanden. Fehlt ein Wert, MUST Laufwerk seine eigene Schätzung verwenden und das kenntlich machen.

#### Scenario: Details einer Aktivität
- **WHEN** der Nutzer eine Aktivität öffnet
- **THEN** sieht er Kurven und Splits dieser Aktivität

### Requirement: Kurven ablesen
Der Nutzer MUST in jeder Kurve einer Aktivität mit Maus, Finger oder Pfeiltasten den Wert an einer Stelle ablesen können, mit Zeit und Strecke. Alle Kurven der Aktivität MUST dabei denselben Moment zeigen.

#### Scenario: Puls und Pace zum selben Moment
- **GIVEN** eine Aktivität mit Puls- und Pacekurve ist geöffnet
- **WHEN** der Nutzer mit dem Cursor auf eine Stelle der Pulskurve zeigt
- **THEN** sieht er dort Puls, Zeit und Strecke und in der Pacekurve die Pace zum selben Moment

#### Scenario: Wert fehlt
- **GIVEN** Intervals.icu liefert keine VO₂max
- **WHEN** die Leistung berechnet wird
- **THEN** nutzt Laufwerk seine Schätzung und beschriftet sie nicht als Messwert der Quelle

### Requirement: Plan als Workouts schreiben
Das System MUST die geplanten Einheiten der nächsten Tage als Workouts (Kategorie WORKOUT, Typ Run) in den Intervals.icu-Kalender schreiben. Jede Einheit MUST eine stabile `external_id` tragen, damit eine Änderung die Einheit ersetzt statt zu duplizieren. Pace-Ziele MUST in der Intervals.icu-Textsyntax (zum Beispiel `5:00/km Pace`) stehen, Wiederholungen als Block. Einheiten, die aus dem Plan verschwinden, MUST gelöscht werden; nur Einheiten mit Laufwerk-`external_id` dürfen gelöscht werden. Senden mehrere Laufwerk-Installationen in denselben Kalender, MUST der Plan der zuletzt sendenden gelten: Hat sie etwas Neues zu senden, MUST sie die noch nicht gelaufenen Workouts der anderen im selben Zeitraum entfernen.

#### Scenario: Neuer Plan
- **GIVEN** ein Plan mit Einheiten in den nächsten 14 Tagen
- **WHEN** der Nutzer synchronisiert
- **THEN** liegt für jede Einheit genau ein Workout im Kalender, mit Dauer und Pace-Ziel

#### Scenario: Plan geändert
- **WHEN** eine Einheit verschoben oder geändert wird und erneut synchronisiert wird
- **THEN** ist das alte Workout ersetzt und es entsteht kein zweites

#### Scenario: PC und Server senden in denselben Kalender
- **GIVEN** Laufwerk auf dem PC hat seinen Plan gesendet
- **WHEN** derselbe Athlet aus seinem Konto auf dem Server einen neuen Plan sendet
- **THEN** steht jeder Tag nur einmal im Kalender, mit der Einheit vom Server

#### Scenario: Fremde Workouts
- **GIVEN** der Kalender enthält vom Nutzer selbst angelegte Workouts
- **WHEN** Laufwerk Einheiten ersetzt oder löscht
- **THEN** bleiben diese unverändert

#### Scenario: Einheit nicht übertragbar
- **WHEN** eine Einheit nicht in die Textsyntax übersetzt werden kann
- **THEN** wird sie übersprungen und in der Meldung mit Datum und Grund genannt

#### Scenario: Lauf schon erledigt
- **GIVEN** das Workout von heute ist gelaufen
- **WHEN** Laufwerk Einheiten ersetzt oder löscht
- **THEN** bleibt es im Kalender, damit es mit dem Lauf verknüpft bleibt

### Requirement: Pace-Ziele auf der Uhr
Intervals.icu gibt Pace-Ziele nur an die Uhr weiter, wenn der Athlet dort eine Schwellenpace hat. Ist das Feld leer, MUST Laufwerk es beim Senden mit seiner Schwellenpace füllen und bereits gesendete, noch nicht gelaufene Laufwerk-Workouts neu anlegen. Einen vorhandenen Wert MUST NOT es ändern. Den eigenen Wert MUST NOT es als Messwert zurücklesen. Gelingt das nicht, MUST die Meldung sagen, dass Pace-Ziele nicht auf die Uhr kommen.

#### Scenario: Schwellenpace fehlt in Intervals.icu
- **GIVEN** ein Athlet ohne Schwellenpace in Intervals.icu und ein Plan mit 3×2 km in 3:40–3:50
- **WHEN** Laufwerk den Plan sendet
- **THEN** enthält das Workout für die Uhr bei jedem 2-km-Schritt das Pace-Band 3:40–3:50

#### Scenario: Eigene Schwellenpace
- **GIVEN** der Athlet hat in Intervals.icu 4:00/km eingetragen
- **THEN** bleibt der Wert unverändert

### Requirement: Gelaufene Blöcke eines Workouts
Ist ein Lauf mit einem Workout verknüpft, MUST das System dessen schnelle Schritte in der Aufzeichnung suchen und als Runden zeigen, mit Ziel, Strecke, Zeit, Pace und Puls; Automatikrunden der Uhr (jeder Kilometer) MUST NOT an ihre Stelle treten. Nicht gelaufene Wiederholungen MUST fehlen. Der Coach MUST dieselben Runden und das Workout bekommen.

#### Scenario: 3×2 km mit Kilometerrunden
- **GIVEN** ein gelaufenes Workout mit 3×2 km, die Uhr hat jeden Kilometer eine Runde beendet
- **THEN** zeigen Workout-Ansicht und Coach drei Belastungen über 2 km

#### Scenario: Wiederholung ausgelassen
- **GIVEN** von 3×2 km wurden zwei gelaufen
- **THEN** erscheinen zwei Belastungen, und der Coach erfährt, dass drei geplant waren

### Requirement: KI-Coach greift auf Intervals.icu zu
Ist Intervals.icu verbunden, MUST der KI-Coach den Kalender lesen, Kalendereinträge löschen, den Plan sofort senden und Details einzelner Läufe (Splits, Intervalle) abrufen können. Löschen MUST nur auf ausdrücklichen Wunsch des Nutzers geschehen, auch bei Einträgen ohne Laufwerk-`external_id`. Ohne Verbindung MUST der Coach diese Werkzeuge nicht haben.

#### Scenario: Workouts auf Wunsch löschen
- **WHEN** der Nutzer den Coach bittet, geplante Workouts zu löschen
- **THEN** liest der Coach den Kalender, löscht genau diese Einträge und nennt sie

#### Scenario: Laufwerk-Einheit gelöscht
- **WHEN** ein von Laufwerk gesendetes Workout gelöscht wird und der Tag noch im Plan steht
- **THEN** legt das nächste Senden es wieder an

#### Scenario: Nicht verbunden
- **GIVEN** Intervals.icu ist nicht verbunden
- **THEN** bietet der Coach keine Intervals.icu-Werkzeuge an

### Requirement: Fehler und Ratenbegrenzung
Das System MUST Anfragen an Intervals.icu mit einem eigenen User-Agent senden, den die Schutzseite des Dienstes zulässt, und die Grenzen (10 Anfragen/s) einhalten. Bei 429 MUST es die Wartezeit aus `Retry-After` beachten, bei kurzer Wartezeit selbst erneut lesen, sonst abbrechen und den Stand sichern. Alle Fehlermeldungen MUST ohne Schlüssel angezeigt werden.

#### Scenario: Ratenlimit
- **WHEN** Intervals.icu mit 429 und einer langen Wartezeit antwortet
- **THEN** bricht Laufwerk ab, zeigt die Wartezeit und behält bereits übernommene Daten

#### Scenario: Dienst nicht erreichbar
- **WHEN** Intervals.icu nicht antwortet
- **THEN** zeigt Laufwerk eine Meldung, und alle bereits gespeicherten Daten bleiben nutzbar
