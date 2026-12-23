## REMOVED Requirements

### Requirement: Umfang vom aktuellen Stand aus steigern
**Reason**: Der Umfang war eine Obergrenze aus dem bisherigen Training und machte Pläne zu vorsichtig.
**Migration**: Ersetzt durch „Umfang nach Zielzeit und Spitzenwoche“.

## ADDED Requirements

### Requirement: Umfang nach Zielzeit und Spitzenwoche
Das System MUST aus Distanz und Zielzeit den nötigen Spitzenumfang bestimmen und der KI für jede Woche einen Zielumfang vorgeben, der darauf hinführt. Der aktuelle Stand MUST nur Einstieg und Steigerung bestimmen und MUST NOT allein von den letzten vier Wochen abhängen.

#### Scenario: Zuletzt wenig gelaufen, hohes Ziel
- **GIVEN** der Nutzer lief zuletzt 37 km pro Woche, früher 69 km, und will in 16 Wochen einen Marathon in 2:55 laufen
- **WHEN** der Plan erstellt wird
- **THEN** führt der Rahmen bis auf mindestens 90 km pro Woche, mit Entlastungswochen und Taper

### Requirement: Wochenziel und Mindestlänge einhalten
Bleibt eine Woche deutlich unter dem Wochenziel, das die KI nennt, MUST das System lockere und lange Läufe verlängern. Einheiten MUST NOT kürzer als die berechnete Mindestlänge sein (8 km, bei kleinem Umfang weniger), außer ein Wunsch verlangt es.

#### Scenario: Woche zu kurz geraten
- **WHEN** die KI für eine Woche 80 km ankündigt und nur 70 km schreibt
- **THEN** werden lockere Läufe länger, bis die Woche etwa 80 km hat; harte Einheiten bleiben unverändert

### Requirement: Ehrgeizige Ziele nach Bestätigung umsetzen
Ist die Zielzeit gemessen an Prognose, Wochen und nötigem Umfang sehr ehrgeizig, MUST das System vor der Planung einmal darauf hinweisen und die Gründe in Zahlen nennen. Bestätigt der Nutzer, MUST der Plan anspruchsvoll auf genau diese Zielzeit ausgerichtet sein und MUST NOT abgeschwächt werden.

#### Scenario: Ziel bestätigt
- **GIVEN** die Prognose ist 3:20 und das Ziel 2:55 in 12 Wochen
- **WHEN** der Nutzer den Plan erstellen lässt
- **THEN** erscheint ein Hinweis mit Prognose, Abstand und nötigem Umfang
- **WHEN** er „Ja, anspruchsvoll planen“ wählt
- **THEN** entsteht der Plan für 2:55 mit schnellerer Steigerung

#### Scenario: Realistisches Ziel
- **WHEN** das Ziel zur Prognose und zum Umfang passt
- **THEN** wird ohne Rückfrage geplant

### Requirement: Verpflegung
Der Planer MUST bei Läufen ab etwa 90 Minuten und bei Rennen ab Halbmarathon in der Notiz empfehlen, was und wie viel der Nutzer zu sich nimmt. Der Coach MUST dieselben Richtwerte verwenden.

#### Scenario: Langer Lauf
- **WHEN** ein Plan einen langen Lauf von 28 km enthält
- **THEN** nennt seine Notiz Kohlenhydrate pro Stunde und Trinken
