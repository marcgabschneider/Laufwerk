## Context

`distanzen.md` nannte je Distanz drei Beispieleinheiten, nur für den Planer. Beide KI-Rollen sollen denselben Katalog kennen.

## Goals / Non-Goals

**Goals:** Pläne verschiedener Nutzer ähneln sich in den Einheiten; Umfang, Pace und Stufe bleiben individuell.
**Non-Goals:** Feste Wochenpläne; Bergläufe (Laufwerk steuert nach Pace, bergauf passt sie nicht).

## Decisions

- **Katalog als eigene Prompt-Datei** `einheiten.md`, eingebunden in Planer und Coach. Keine zweite Liste in `distanzen.md`.
- **Einstieg und Spitze statt einer festen Einheit:** Die Stufe hängt vom Umfang ab, die Einheit bleibt dieselbe.
- **Vorgabe im Prompt, keine Sperre im Code:** Wünsche dürfen abweichen.

## Quellen

- 5 km: Serie 400 → 600 → 800 → 1000 m mit Wochenangaben von McMillan (https://www.mcmillanrunning.com/best-5k-workout/), 200er und Tempolauf ebenda, 5 × 1200 m COROS (https://coros.com/au/stories/coros-coaches/race-specific-training-a-workout-for-5k-runners)
- 10 km: Outside (https://www.outsideonline.com/health/running/training-advice/workouts/specific-training-for-5k-and-10k/), RunMotion (https://en.run-motion.com/10k-training-best-workouts-run-faster/), Active (https://www.active.com/running/Articles/7-Workouts-to-Run-Your-10K-PR.htm)
- Halbmarathon: Active (https://www.active.com/running/articles/half-marathon-specific-workouts), Outside (https://www.outsideonline.com/health/running/training-advice/workouts/3-ingredients-for-half-marathon-training/), marathons.com (https://www.marathons.com/de/tipps/acht-intervalleinheiten-mit-denen-sie-sich-vom-10-km-bis-zum-marathon-steigern_n82m)
- Marathon: Runner's World (https://www.runnersworld.de/lauftraining/tempotraining-in-der-marathonvorbereitung/), Steffny (https://herbertsteffny.hier-im-netz.de/pdfs/marathonplan359steffny.pdf), Outside (https://www.outsideonline.com/health/running/training-advice/marathon/8-key-workouts-to-master-as-a-marathoner/), Strength Running (https://strengthrunning.com/2017/09/training-marathon-workouts/), marathons.com
- Vom Nutzer vorgegeben: 4 × 15 min und 3 × 20 min, 10 × 1 min plus 30/35/40 min, Tempodauerlauf in Z3 bei jeder Distanz
- Allgemeiner Rahmen: claude-running-coach (https://github.com/ColinEberhardt/claude-running-coach), dort nur Einheitentypen mit Spannen

Meilen sind auf glatte Kilometer gerundet. Zwischenstufen und die Zuordnung zu Laufwerks Zonen sind eigene Festlegungen.

## Risks / Trade-offs

- Pläne werden gleichförmiger → gewollt; mehrere Einheiten je Zweck sorgen für Wechsel.
- Die Quellen sind Trainerempfehlungen, keine Studien → Stufen richten sich nach Umfang, die 48-Stunden-Regel bleibt.
