# Tasks

## 1. Katalog und Seitenabruf

- [x] 1.1 Katalog der 22 laufszene.de-Pläne (Distanz, Zielzeit, URL) und Auswahl nach nächstliegender Zielzeit in der Engine; Tests: HM-Ziel 1:27:00 → 1:25, 10 km ohne Ziel bei Prognose 41:10 → 42 min, 5 km → kein Treffer
- [x] 1.2 Server-Route, die eine Katalog-URL lädt und das HTML auf Tabellenzeilen und Absätze reduziert, nur für Adressen aus dem Katalog; Test mit gespeicherter Beispielseite (nicht im Repo, nur temporär): Text enthält „Voraussetzung“ und alle Wochenüberschriften
- [x] 1.3 Vorlagen-Cache pro URL im Datenordner; prüfen: zweiter Abruf derselben URL macht keine Netzwerkanfrage

## 2. Vorlage lesen und prüfen

- [x] 2.1 KI-Modus `template` in `/api/ai` mit Prompt für das Vorlagen-JSON (Design, Entscheidung 2), inkl. Auflösen zusammengefasster Wochen; prüfen mit einer echten laufszene-Seite: alle Wochen einzeln, Paces übernommen, keine HF-Ziele
- [x] 2.2 Prüfung des Vorlagen-JSON (DSL gültig, Wochen lückenlos, Voraussetzungen plausibel), bei Fehler ein zweiter Versuch, danach „keine Vorlage“; Tests für gültige und kaputte Vorlagen
- [x] 2.3 Voraussetzungs-Vergleich in der Engine (Leistung, Umfang als Maximum aus 4- und 12-Wochen-Schnitt, Einheiten); Tests: Prognose 36:54 erfüllt „10 km in 38:00“, 45 km Schnitt verfehlt „80–90 km“ mit Soll und Ist im Ergebnis

## 3. Websuche je KI-Anbieter

- [x] 3.1 `web`-Schalter in `ChatReq`; `claude-cli` schaltet `WebSearch,WebFetch` frei, sonst bleibt `--tools ''`; prüfen: Coach-Aufruf ohne Web-Tools, Modus `template` mit Web-Tools
- [x] 3.2 `anthropic`: Server-Tools `web_search`/`web_fetch` (Versionen gegen aktuelle Doku prüfen), `pause_turn` fortsetzen; Test gegen den Mock in `web/test/mock-llm.mjs` (um Server-Tool-Antwort erweitert)
- [x] 3.3 `openai` bei api.openai.com: Websuche-Aufruf über Responses API mit `web_search`; Test gegen erweiterten Mock
- [x] 3.4 Gemini-Endpunkt: Websuche-Aufruf über native Gemini-API mit `google_search`, gleicher Schlüssel; Test gegen erweiterten Mock
- [x] 3.5 Andere Endpunkte und Fehler der Websuche ergeben „keine Vorlage“ mit kurzer Meldung statt Abbruch; Test: lokaler Endpunkt + Modus `template` → kein Fehlerstatus
- [x] 3.6 README und AI_GUIDE: welche KI Websuche hat und was dafür nötig ist (z. B. Freigabe in der Anthropic Console)

## 4. Plan-Assistent

- [x] 4.1 Ablauf in `makePlanAI`: Vorlage finden (Katalog, sonst Websuche) → lesen → Voraussetzungen prüfen → Plan anpassen; Fortschritt nennt den aktuellen Schritt; prüfen im Browser mit Ziel 10 km in 40:00
- [x] 4.2 Rückfrage bei nicht erfüllten Voraussetzungen mit Soll/Ist, „Trotzdem erstellen“ / „Abbrechen“; prüfen im Browser mit einem Plan über dem eigenen Niveau (z. B. Marathon 2:40)
- [x] 4.3 Wochen-Zuordnung (Aufbau bei mehr Zeit, Einstieg bei weniger Zeit) berechnen und mit Vorlage und Regeln in den Planer-Prompt geben; `web/prompts/planner.md` um die Vorlagen-Regeln ergänzen; Tests für die Zuordnung: 16/12 → 4 Aufbauwochen, 3/12 → Einstieg Woche 10
- [x] 4.4 Plan speichert `template` (Titel, Quelle, URL) und zeigt Titel mit Link; Vorlage als Dokument `vorlage` speichern bzw. beim Löschen oder Ersetzen des Plans entfernen; prüfen: `web/data/vorlage.json` entsteht und verschwindet mit dem Plan
- [x] 4.6 Zielzeit-Vorschlag ohne Zielzeit: KI schlägt eine realistische Zielzeit mit kurzer Begründung vor, „Ja“ übernimmt sie, „Andere Zielzeit“ führt zurück ins Zielzeit-Feld; prüfen im Browser mit 10 km ohne Zielzeit
- [x] 4.5 Ohne Vorlage bleibt die freie Erstellung; prüfen mit lokalem Modell und Ziel 5 km: Plan entsteht, keine Vorlage angezeigt

## 5. Coach

- [x] 5.1 `knowledge/vorlage.md` aus der gespeicherten Vorlage erzeugen und im Coach-Modus fest einbinden; Test in `web/test/rag.test.ts`: Coach-Kontext enthält die Vorlage
- [x] 5.2 `web/prompts/coach.md`: Umplanungen und Alternativen aus der Vorlage ableiten, Paces beibehalten; prüfen im Chat: „Ersetze die Intervalle am Mittwoch“ → Alternative mit Pace aus der Vorlage

## 6. Gesamtprüfung

- [x] 6.1 Ende-zu-Ende mit Claude-Abo: Halbmarathon 1:30 in 16 Wochen → Aufbau + Vorlage, Garmin-Upload zeigt Pace-Ziele; `npm test` und Build grün
