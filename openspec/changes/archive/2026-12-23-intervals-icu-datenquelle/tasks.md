## 1. API gegen die echte Intervals.icu prüfen

- [x] 1.1 Mit dem Testkonto Stream-Namen (`/activity/{id}/streams`), Intervalle und Athletendaten (Sport-Einstellungen, Wellness, VO₂max) abfragen und die Felder in `design.md` bestätigen oder korrigieren
- [x] 1.2 Ein Workout mit Wiederholungen (`3x`) anlegen und prüfen, ob es mit Pace-Zielen in Garmin Connect und auf der Uhr ankommt (18.12.: `3x`-Block mit Pace-Bereichen kam in Garmin Connect und auf der Uhr an)

## 2. Intervals-Modul

- [x] 2.1 `web/lib/intervals.ts` mit Fetch-Wrapper anlegen: Basic-Auth, Browser-User-Agent, Timeout, 10 Anfragen/s, `Retry-After` bei 429, Schlüssel aus Fehlertexten entfernen
- [x] 2.2 Ablage des Schlüssels in `users/<id>/.laufwerk/intervals.json` (Lesen, Schreiben, Löschen), vom ZIP-Export des Vaults ausgenommen, nie in API-Antworten
- [x] 2.3 Verbinden (Testabfrage, 401/403 melden) und Trennen
- [x] 2.4 Tests für Wrapper, Fehlertexte ohne Schlüssel und Nutzertrennung (Anna/Ben)

## 3. Aktivitäten und Leistungswerte lesen

- [x] 3.1 Zuordnung Intervals-Aktivität auf `Activity` (Typ, Start, Distanz, Dauer, Puls, Höhenmeter), leere Platzhalter überspringen
- [x] 3.2 Laden in Zeitblöcken mit Speichern nach jedem Block, inkrementell ab `lastSync` mit Überlappung, Zusammenführung mit Altdaten ohne Duplikate
- [x] 3.3 Details einer Aktivität (Kurven, Runden, km-Splits aus Streams) für die bestehende Detailansicht
- [x] 3.4 Leistungswerte aus Athleten- und Wellnessdaten in das Dokument `garmin` (umbenennen zu `leistung`, wo nötig) übernehmen, Quelle kenntlich machen, `knowledge.ts` anpassen
- [x] 3.5 Tests für Zuordnung, Duplikate und Teilfehler

## 4. Plan schreiben

- [x] 4.1 `dayToIntervals`: Plan-DSL in die Intervals.icu-Textsyntax übersetzen (Dauer, Pace-Ziel, Wiederholungen), nicht übertragbare Einheiten melden
- [x] 4.2 Upsert über `events/bulk` mit `external_id` (`lw-<nutzerkurz>-<datum>`), Löschen entfallener Einheiten über `bulk-delete`, Hash-Vergleich gegen unnötiges Senden
- [x] 4.3 Vorschau (was würde angelegt, ersetzt, gelöscht) behalten
- [x] 4.4 Tests für Übersetzung (Beispiele aus dem Plan), Ersetzen ohne Duplikat und Schutz fremder Workouts

## 5. Routen

- [x] 5.1 `app/api/quelle/{verbinden,status,laden,plan,aktivitaet}` anlegen, `app/api/me` auf `connections.quelle` umstellen
- [x] 5.2 Alte Routen unter `app/api/garmin/` entfernen

## 6. Frontend

- [x] 6.1 Verbindungsmaske: API-Schlüssel eintragen, Schritt-für-Schritt-Hinweis (Konto bei intervals.icu anlegen, Quelle verbinden, Schlüssel unter Einstellungen → Developer Settings erzeugen)
- [x] 6.2 Nach dem Verbinden Button und Status ohne Neuladen wechseln, danach direkt synchronisieren
- [x] 6.3 Texte und Meldungen von „Garmin“ auf „Datenquelle“ bzw. die verbundene Marke ändern, Fortschritt und Fehler („Download unvollständig“) behalten
- [x] 6.4 Einstellungen: Verbindung trennen, Zeitpunkt des letzten Abrufs

## 7. Abbau und Dokumentation

- [x] 7.1 `garmin.ts`, `garmin_bridge.py`, `GARMIN_*`-Variablen, `uv`- und garmin-mcp-Schritte aus `start.sh`, `.env.example` und Skripten entfernen
- [x] 7.2 `README.md` und `AI_GUIDE.md` auf Intervals.icu umstellen (Einrichtung, Datenschutz, Grenzen, Hinweis zum Schlüssel)
- [x] 7.3 Die Anforderung „Garmin pro Nutzer verbinden“ im Delta `nutzer-vault/specs/nutzer-konten` durch einen Verweis auf `datenquelle-intervals` ersetzen

## 8. Abnahme

- [x] 8.1 Ablauf von Hand: neues Konto, Schlüssel eintragen, Synchronisieren, Plan erstellen, Plan erscheint in Intervals.icu und Garmin Connect (07.12.: 193 Aktivitäten übernommen, Plan „Silvesterlauf“ erstellt, 10 Laufwerk-Workouts im Intervals.icu-Kalender, in Garmin Connect vom Nutzer gesehen)
- [x] 8.2 Zwei Konten parallel, getrennte Daten und Schlüssel
- [x] 8.3 `npm test` und `openspec validate` bestehen

## 9. KI-Coach mit Zugriff auf Intervals.icu

- [x] 9.1 `intervalsCalendar` und `intervalsDeleteEvents` in `lib/intervals.ts`, Route `GET/DELETE /api/quelle/kalender`; Test: Laufwerk-Einträge erkannt, Löschen per ID, Eingaben geprüft, Sendestand zurückgesetzt
- [x] 9.2 Coach-Werkzeuge `intervals_calendar`, `intervals_delete`, `intervals_send_plan`, `activity_details` im Frontend, nur bei bestehender Verbindung
- [x] 9.3 Coach-Prompt: was die Werkzeuge können, Löschen nur auf Wunsch, Garmin-eigene Pläne nicht erreichbar
