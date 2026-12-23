## Context

Die Werkzeugschleife läuft im Browser, höchstens fünf Runden. Der Plan entsteht über `sample.json` im Modus `plan`.

## Goals / Non-Goals

**Goals:** eine Rückfrage, dann Umsetzung; ganze Pläne im Chat; prüfbares Ergebnis.
**Non-Goals:** eigene Oberfläche zum Bearbeiten ganzer Wochen neben dem Chat.

## Decisions

- **`change_volume` rechnet ohne KI.** Prozentwert je Woche, lockere und lange Läufe werden länger oder kürzer, harte bleiben. Schnell und exakt. Was nicht hineinpasst, steht in der Antwort, dann baut der Coach mit `change_plan` um.
- **`change_plan` ruft den Planer** mit dem bestehenden Plan und dem Wunsch auf und ersetzt nur die betroffenen Wochen. Vergangene Tage und das Rennen bleiben. Erst wenn die Antwort vollständig ist, wird etwas ersetzt.
- **`create_plan` nutzt denselben Weg wie das Formular**, samt Vorschlag bei fehlender Zielzeit und Hinweis bei ehrgeizigem Ziel. Der Coach gibt den Hinweis weiter und ruft nach der Bestätigung mit `confirmed` erneut auf.
- **Nach einem Umbau erzwingt Laufwerk keinen Ruhetag und keine Mindestlänge**, sonst würde ein ausdrücklicher Wunsch wieder zurückgedreht.
- **Rückgängig** gilt weiter für alles, was eine Antwort geändert hat, auch einen neuen Plan.
- **Ausnahme vom Umsetzen:** akute Warnzeichen wie Brustschmerz, Atemnot, Schwindel oder Fieber.

## Risks / Trade-offs

- Ein Umbau des ganzen Plans dauert mit der KI einige Minuten → der Chat zeigt, woran gearbeitet wird, und lässt sich stoppen.
