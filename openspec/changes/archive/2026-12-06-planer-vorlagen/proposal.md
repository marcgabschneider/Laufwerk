# Proposal

## Why

Der KI-Planer erstellt Trainingspläne heute frei aus eigenem Wissen, ohne Vorbild. Bewährte Pläne von namhaften Seiten (vor allem laufszene.de mit Plänen für 10 km, Halbmarathon und Marathon in vielen Zielzeiten) sind verlässlicher. Die KI soll sie als Vorlage übernehmen und vor allem an Wochenplan, Zeitraum und Wünsche des Nutzers anpassen.

## What Changes

- Der Planer sucht vor dem Erstellen eine Vorlage: zuerst in einem festen Katalog der laufszene.de-Pläne (10 km, Halbmarathon, Marathon, je nach Zielzeit), sonst über die Websuche der eingestellten KI bei namhaften Quellen.
- Websuche als Tool für die KI, über die eingebaute Suche des jeweiligen Anbieters: Claude-Abo (Claude Code), Claude API, OpenAI (Responses API), Gemini (eigene API). Lokale Modelle haben keine Websuche; für sie gilt nur der Katalog.
- Die Voraussetzungen einer Vorlage (z. B. „10 km in 38:00, 80–90 km/Woche“) werden mit dem aktuellen Stand des Nutzers verglichen. Sind sie nicht erfüllt, fragt Laufwerk nach, ob der Nutzer den Plan trotzdem will.
- Der Plan übernimmt die Paces der Vorlage. Pläne sind pace-basiert, Herzfrequenz-Angaben der Vorlage entfallen.
- Die KI passt die Vorlage an: Lauftage und Zeitfenster, Wünsche, mehr Zeit bis zum Rennen (sanfter Aufbau ab dem aktuellen Wochenschnitt), weniger Zeit (Einstieg in der passenden Vorlagenwoche, ggf. leicht angepasst).
- Die gewählte Vorlage wird lokal gespeichert. Coach und spätere Umplanungen bauen auf ihr auf.
- Ohne passende Vorlage erstellt der Planer den Plan wie bisher frei.

## Capabilities

### New Capabilities
- `trainingsplan-vorlagen`: Vorlage finden (Katalog, Websuche), Voraussetzungen prüfen, gewählte Vorlage lokal speichern.
- `trainingsplan-erstellung`: Plan aus Vorlage oder frei erstellen und an Nutzer, Zeitraum und Wünsche anpassen; Umplanen durch den Coach auf Basis der Vorlage.
- `ki-websuche`: Websuche und Seitenabruf als Werkzeug der KI, je nach KI-Anbieter.

### Modified Capabilities
<!-- Noch keine Specs im Projekt. -->

## Impact

- `frontend/app.js`: Planer-Ablauf (Vorlage suchen, Rückfrage bei Voraussetzungen, Anzeige der Vorlage im Plan).
- `web/lib/llm.ts`: Websuche je Adapter; neuer Adapter für die Gemini-API; OpenAI über die Responses API, wenn Websuche gebraucht wird.
- `web/app/api/`: neue Route(n) für Katalog und Vorlagen-Abruf.
- `web/prompts/planner.md`, `web/lib/knowledge.ts`: Vorlage im Planer-Prompt und in der Wissensbasis für den Coach.
- Datenablage: neue lokale Datei für die Vorlage (vorerst in `web/data/`, wird mit der geplanten Nutzer-Datenbank überarbeitet).
- Inhalte von laufszene.de werden nur zur Laufzeit geladen und lokal gespeichert, nie im Repo.
