## Context

Jede geplante Einheit ist ein Lauf mit Workout-Notation, höchstens eine pro Tag. Kilometer, Ruhetage, Export und Senden bauen darauf auf.

## Goals / Non-Goals

**Goals:** Krafttraining neben den Läufen, ohne dass Laufberechnungen sich ändern.
**Non-Goals:** andere Sportarten, Übungen auf der Uhr, Gewichte protokollieren.

## Decisions

- **Eigene Liste statt neuer Lauf-Typ.** Dokument `kraft` mit `{ date, title, min, notes }`, höchstens eine Einheit je Tag, gespeichert als `Krafttraining.md`. So kann Kraft am selben Tag wie ein Lauf stehen, und Kilometer, Ruhetag und Senden bleiben unberührt.
- **Nicht an die Uhr.** Intervals.icu nimmt Krafteinheiten an, gibt an Garmin nach Nutzerberichten aber nur Zeitblöcke ohne Übungen, Wiederholungen und Gewicht weiter ([Forum](https://forum.intervals.icu/t/advanced-strength-workout-builder/115495)). Eine offizielle Aussage dazu fehlt. Deshalb nur im Kalender von Laufwerk.
- **Übungen als freier Text** (`notes`), eine pro Zeile.

## Risks / Trade-offs

- Krafttraining erscheint nicht auf der Uhr → kann später als Zeitblock ergänzt werden, falls gewünscht.
