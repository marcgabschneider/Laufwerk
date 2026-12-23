# trainingsplan-erstellung Specification

## Purpose

Erstellt aus eingebautem Trainingswissen und den Daten des Nutzers einen pace-basierten Trainingsplan, der zu Ziel, Zeitraum, Wochenplan und Wünschen passt.

## Requirements

### Requirement: Plan aus eingebautem Trainingswissen
Die KI MUST den Plan selbst schreiben, aus den im Projekt liegenden Trainingsprinzipien, den Richtwerten der Distanz und den Daten des Nutzers. Das Wissen MUST für 5 km, 10 km, Halbmarathon und Marathon vollständig vorliegen: Spitzenumfang nach Zielzeit, Phasen, Schlüsseleinheiten, langer Lauf und Taper.

#### Scenario: Marathon in 2:50
- **GIVEN** das Ziel ist ein Marathon in 2:50 und die Wochen reichen für den Aufbau
- **WHEN** der Plan erstellt wird
- **THEN** liegt der Spitzenumfang bei etwa 112 km pro Woche, ohne dass eine Internetsuche stattfindet

### Requirement: Ruhetag
Jede Woche des Plans MUST mindestens einen Tag ohne Lauf haben, außer der Nutzer hat 7 Lauftage gewählt.

#### Scenario: KI plant sieben Läufe
- **GIVEN** „Automatisch“ bei den Lauftagen
- **WHEN** die KI für eine Woche sieben Läufe schreibt
- **THEN** streicht das System den kürzesten lockeren Lauf und verlängert andere lockere Läufe

### Requirement: Mittellanger Lauf und Wechsel der langen Läufe
Der Planer MUST ab 4 Lauftagen einen mittellangen Lauf unter der Woche vorsehen und nach der Grundlagenphase lange Läufe zwischen locker und mit Tempo abwechseln.

#### Scenario: Aufbauphase
- **GIVEN** ein Plan mit 6 Lauftagen
- **WHEN** zwei normale Wochen der Aufbauphase aufeinander folgen
- **THEN** hat jede einen mittellangen Lauf, und nur einer der beiden langen Läufe enthält Tempo

### Requirement: Umplanen auf Basis des Plans
Der Coach MUST Änderungen aus dem bestehenden Plan und denselben Trainingsprinzipien ableiten wie der Planer.

#### Scenario: Einheit tauschen
- **WHEN** der Nutzer den Coach bittet, eine Intervalleinheit zu ersetzen
- **THEN** schlägt der Coach eine Einheit mit gleichem Zweck und Tempo vor

### Requirement: Einheiten nach Pace
Alle Einheiten MUST über Pace bzw. Zonen der Pace definiert sein, nicht über Herzfrequenz.

#### Scenario: Einheit auf der Uhr
- **WHEN** eine Einheit des Plans an die Uhr gesendet wird
- **THEN** hat sie ein Pace-Ziel und kein HF-Ziel

### Requirement: Lauftage und Zeitfenster einhalten
Die KI MUST die Einheiten auf die Lauftage und Zeitfenster des Nutzers legen und seine Wünsche (z. B. Urlaub, feste Termine, weitere Rennen) umsetzen.

#### Scenario: Tag ohne Zeit
- **GIVEN** der Nutzer hat dienstags „Keine“ Zeit
- **WHEN** der Plan erstellt wird
- **THEN** liegt dienstags kein Lauf

### Requirement: Lauftage automatisch als Voreinstellung
Neue Profile MUST bei „Lauftage pro Woche“ mit „Automatisch“ starten. Dann MUST die KI die Zahl der Lauftage selbst festlegen. Eine vom Nutzer gewählte Zahl MUST erhalten bleiben.

#### Scenario: Neues Konto
- **WHEN** ein Nutzer ohne Profil seinen ersten Plan erstellt
- **THEN** steht „Automatisch“ und die KI bekommt „nicht festgelegt – du entscheidest“

### Requirement: Zielzeit-Vorschlag
Gibt der Nutzer keine Zielzeit an, MUST die KI vor der Planerstellung eine realistische Zielzeit vorschlagen, begründet mit den Wochen bis zum Rennen und der aktuellen Form (z. B. Schwellentempo, Prognose). Der Nutzer MUST den Vorschlag annehmen oder eine eigene Zielzeit eingeben; erst dann wird der Plan erstellt.

#### Scenario: Keine Zielzeit angegeben
- **GIVEN** das Ziel ist 10 km in 12 Wochen ohne Zielzeit
- **WHEN** der Nutzer einen Plan erstellen lässt
- **THEN** zeigt das System einen begründeten Vorschlag und fragt nach Zustimmung

#### Scenario: Vorschlag abgelehnt
- **WHEN** der Nutzer den Vorschlag ablehnt
- **THEN** erstellt das System noch keinen Plan, und der Nutzer gibt eine eigene Zielzeit ein

### Requirement: Umfang nach Zielzeit und Spitzenwoche
Das System MUST den Umfang jeder Woche aus einer gespeicherten Tabelle nach Distanz und Zielzeit nehmen (`web/prompts/umfang.md`), vom Rennen 16 Wochen zurückgerechnet: +10 % pro Woche, jede 4. Woche −25 %, eine Spitzenwoche, dann Taper. Für den Marathon MUST sie 2:30 bis 4:00 in Schritten von 5 Minuten enthalten; Zeiten dazwischen MUST gemittelt werden. Plan und Coach MUST dieselbe Tabelle verwenden. Der aktuelle Stand MUST nur bei mehr als 16 Wochen zählen und MUST NOT allein von den letzten vier Wochen abhängen.

#### Scenario: Genau 16 Wochen
- **WHEN** ein Marathonplan für 2:50 über 16 Wochen erstellt wird
- **THEN** startet der Rahmen bei etwa 63 km und erreicht in Woche 11 einmal 112 km, egal wie viel der Nutzer gerade läuft

#### Scenario: Mehr Zeit
- **GIVEN** der Nutzer läuft etwa 40 km pro Woche
- **WHEN** der Plan 24 Wochen hat
- **THEN** führen die ersten 8 Wochen gleichmäßig von 40 km an die erste Woche der Tabelle heran

#### Scenario: Weniger Zeit
- **WHEN** der Plan nur 10 Wochen hat
- **THEN** gelten die letzten 10 Wochen der Tabelle

### Requirement: Umfang sinnvoll verteilen
Der Planer MUST die Zahl der Läufe aus dem Umfang der Woche ableiten, mit einem langen Lauf, harten Einheiten aus dem Katalog und höchstens 6 Läufen, außer der Nutzer legt etwas anderes fest.

#### Scenario: Woche mit 63 km
- **WHEN** eine Woche 63 km hat und keine Zahl von Lauftagen vorgegeben ist
- **THEN** plant die KI etwa 5 Läufe

### Requirement: Wochenziel und Mindestlänge einhalten
Bleibt eine Woche deutlich unter dem Wochenziel, das die KI nennt, MUST das System lockere und lange Läufe verlängern. Einheiten MUST NOT kürzer als die berechnete Mindestlänge sein (8 km, bei kleinem Umfang weniger), außer ein Wunsch verlangt es.

#### Scenario: Woche zu kurz geraten
- **WHEN** die KI für eine Woche 80 km ankündigt und nur 70 km schreibt
- **THEN** werden lockere Läufe länger, bis die Woche etwa 80 km hat; harte Einheiten bleiben unverändert

### Requirement: Ehrgeizige Ziele nach Bestätigung umsetzen
Ist die Zielzeit gemessen an Prognose und Wochen sehr ehrgeizig oder startet der Plan deutlich über dem heutigen Umfang, MUST das System vor der Planung einmal darauf hinweisen und die Gründe in Zahlen nennen. Bestätigt der Nutzer, MUST der Plan anspruchsvoll auf genau diese Zielzeit ausgerichtet sein und MUST NOT abgeschwächt werden.

#### Scenario: Ziel bestätigt
- **GIVEN** die Prognose ist 3:20 und das Ziel 2:55 in 12 Wochen
- **WHEN** der Nutzer den Plan erstellen lässt
- **THEN** erscheint ein Hinweis mit Prognose und Abstand
- **WHEN** er „Ja, anspruchsvoll planen“ wählt
- **THEN** entsteht der Plan für 2:55

#### Scenario: Start weit über dem heutigen Umfang
- **GIVEN** der Nutzer läuft zuletzt etwa 35 km pro Woche und will in 16 Wochen 2:50 laufen
- **WHEN** er den Plan erstellen lässt
- **THEN** nennt der Hinweis beide Umfänge, und nach der Bestätigung startet der Plan mit dem hohen Umfang

#### Scenario: Realistisches Ziel
- **WHEN** das Ziel zur Prognose und zum Umfang passt
- **THEN** wird ohne Rückfrage geplant

### Requirement: Verpflegung
Der Planer MUST bei Läufen ab etwa 90 Minuten und bei Rennen ab Halbmarathon in der Notiz empfehlen, was und wie viel der Nutzer zu sich nimmt. Der Coach MUST dieselben Richtwerte verwenden.

#### Scenario: Langer Lauf
- **WHEN** ein Plan einen langen Lauf von 28 km enthält
- **THEN** nennt seine Notiz Kohlenhydrate pro Stunde und Trinken

### Requirement: Krafttraining im Plan
Das Formular MUST anbieten, wie oft pro Woche Krafttraining geplant wird; Voreinstellung ist keines. Wählt der Nutzer eine Zahl, MUST die KI Krafteinheiten passend zu harten und langen Läufen legen und in der Rennwoche weglassen.

#### Scenario: Zweimal pro Woche
- **GIVEN** „Krafttraining pro Woche“ steht auf 2
- **WHEN** der Plan erstellt wird
- **THEN** enthalten die normalen Wochen je zwei Krafteinheiten mit Dauer und Übungen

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

### Requirement: Einheiten aus dem Katalog
Das System MUST für 5 km, 10 km, Halbmarathon und Marathon einen Katalog typischer harter Einheiten mit Phase, Einstieg und Spitze enthalten. Der Planer MUST harte Einheiten und lange Läufe mit Tempo daraus wählen, nach dem Katalog benennen und alle Kerneinheiten der Distanz einplanen, wenn der Plan lang genug ist. Der Tempodauerlauf in Z3 MUST bei jeder Distanz Kerneinheit sein. Ausdrückliche Wünsche MUST vorgehen.

#### Scenario: Zwei Läufer mit derselben Distanz
- **GIVEN** zwei Nutzer planen einen Marathon, einer in 2:50, der andere in 3:45
- **WHEN** beide Pläne erstellt werden
- **THEN** enthalten beide Tempodauerlauf, Marathonblöcke und lange Läufe mit Marathontempo, in unterschiedlicher Länge und Pace

#### Scenario: Entlastungswoche
- **WHEN** eine Woche der Entlastung dient
- **THEN** steht dort höchstens die Einstiegsstufe einer Einheit

#### Scenario: Eigener Wunsch
- **WHEN** der Nutzer eine Einheit will, die nicht im Katalog steht
- **THEN** wird sie so eingeplant

### Requirement: Blöcke im Halbmarathon- und Marathontempo
Pläne für Halbmarathon und Marathon MUST Blöcke im Halbmarathon- und Marathontempo enthalten, wobei die Blocklänge das Tempo bestimmt: 10–15 Minuten im Halbmarathontempo, 20–40 Minuten im Marathontempo; auf dem Weg zum Halbmarathon auch 20 Minuten im Halbmarathontempo. Beide Tempos MUST das System aus der Zielzeit berechnen.

#### Scenario: Marathon in 3:00
- **GIVEN** das Ziel ist ein Marathon in 3:00
- **WHEN** der Plan 3 × 10 min im Halbmarathontempo enthält
- **THEN** steht in der Einheit eine Pace von etwa 4:02–4:09/km
