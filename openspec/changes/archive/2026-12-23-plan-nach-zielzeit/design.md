## Context

`trainingBase` liefert den Stand, `volumeFrame` daraus eine Obergrenze je Woche. Den Spitzenumfang nach Zielzeit kannte bisher nur der Prompt (`distanzen.md`), die Berechnung nicht.

## Goals / Non-Goals

**Goals:** Umfang aus Zielzeit und Spitzenwoche; ein Einwand mit Zahlen, danach Umsetzung.
**Non-Goals:** Vorlagen übernehmen; medizinische Beurteilung.

## Decisions

- **Tabelle „Spitzenumfang nach Zielzeit“ zieht in die Engine** (`peakVolume`), der Prompt bekommt den fertigen Wert. So gibt es eine Quelle statt zwei. Andere Distanzen und Zielzeiten werden umgerechnet (Riegel) und zwischen den Zeilen interpoliert.
- **Einstieg** = größter Wert aus Ø 4 Wochen, Ø 12 Wochen und 60 % des besten 4-Wochen-Schnitts der letzten 26 Wochen. Nach einer echten Pause weiter die Hälfte des alten Stands.
- **Rahmen** steigt wie bisher bis zum Spitzenumfang, hält ihn und nennt Entlastungs-, Taper- und Rennwochen. Bestätigt der Nutzer ein ehrgeiziges Ziel, steigt er schneller (40 % statt 25 % je Woche bis zum schon Verkrafteten, 25 % statt 15 % darüber).
- **Ehrgeizig** heißt: Zielzeit mehr als 2 % + 0,25 % je Woche schneller als die Prognose, oder der nötige Spitzenumfang ist mit normaler Steigerung nicht zu 90 % erreichbar. Berechnet, ohne KI-Aufruf.
- **Angleichen** an das Wochenziel, das die KI selbst nennt, nicht an den Rahmen: So bleiben Urlaub und andere Wünsche erhalten.

## Risks / Trade-offs

- Mehr Umfang erhöht das Verletzungsrisiko → der Hinweis nennt es, Entlastungswochen und Ruhetag bleiben.
- Die Raten sind Praxiswerte, keine Studienergebnisse → sie stehen an einer Stelle (`RAMP`).
