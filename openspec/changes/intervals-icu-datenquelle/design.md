## Context

Laufwerk spricht heute über `web/lib/garmin.ts` und `scripts/garmin_bridge.py` (Python/uv, garmin-mcp) mit Garmin. Das hat drei Probleme: inoffizielle Anmeldung mit Cloudflare-Sperre, sehr langsamer Einzel-Download, nur Garmin. Der Test mit dem eigenen Intervals.icu-Konto hat belegt: Basic-Auth (`API_KEY:<Schlüssel>`), Athleten-ID `0`, `GET /athlete/0/activities`, `POST /athlete/0/events/bulk?upsert=true&upsertOnUid=false&updatePlanApplied=false` und `PUT /athlete/0/events/bulk-delete` funktionieren; ein Workout mit einem Pace-Schritt kam in Garmin Connect an. Intervals.icu parst `5:00/km Pace` zu `secs/km: 300`.

## Goals / Non-Goals

**Goals:**
- Eine Datenquellen-Schicht für alle Marken, ohne Python und ohne Passwörter der Nutzer.
- Gleiche Funktionen wie heute: Aktivitäten, Details, Leistungswerte, Plan auf die Uhr.
- Schlüssel pro Nutzer im Vault, Eingabe im Frontend.

**Non-Goals:**
- Kein eigener Garmin-/Coros-/Strava-Zugang, keine OAuth-Anwendung bei Intervals.icu (Schlüssel reicht für den privaten Betrieb).
- Kein Schreiben von Aktivitäten nach Intervals.icu.
- Kein automatischer Hintergrund-Sync (weiter per Klick).

## Decisions

1. **Schlüssel im Vault, nicht in `.env.local`.** Ablage in der internen Datei `users/<id>/.laufwerk/intervals.json` (nicht in den sichtbaren Notizen, nicht im ZIP-Export des Vaults). Die API gibt nur `connected`, Athleten-ID und Zeitstempel zurück, nie den Schlüssel. Alternative `.env.local` scheidet aus, weil es mehrere Nutzer gibt.
2. **Ein Modul `web/lib/intervals.ts`** ersetzt `garmin.ts`. Die Routen unter `app/api/garmin/*` werden zu `app/api/quelle/*` (`verbinden`, `status`, `laden`, `plan`, `aktivitaet`), und `me` liefert `connections.quelle`. Das Frontend ersetzt „Garmin“ durch „Datenquelle“; Texte nennen Intervals.icu und die verbundene Marke.
3. **Authentifizierung:** Basic-Auth, Athleten-ID `0` (= Athlet des Schlüssels; das Frontend fragt sie nicht ab, die API nimmt sie optional an), Browser-User-Agent wegen Cloudflare. Ein einziger Fetch-Wrapper erzwingt Timeout, 10 Anfragen/s, `Retry-After` bei 429 und entfernt den Schlüssel aus Fehlertexten.
4. **Aktivitäten lesen:** `GET /athlete/{id}/activities?oldest=…&newest=…` in Zeitfenstern (Wochen- oder Monatsblöcke), danach nur ab `lastSync` minus 2 Tage Überlappung. Zuordnung auf das bestehende `Activity`-Format; Eindeutigkeit über die Intervals-ID. Aktivitäten ohne Distanz oder Zeit werden übersprungen. Nach jedem Block wird gespeichert, damit ein Abbruch nichts verliert (anders als heute).
5. **Details:** `GET /activity/{id}` mit `intervals=true` und `/activity/{id}/streams` für Puls, Pace, Höhe; km-Splits berechnet Laufwerk selbst aus den Streams. Geprüft am 07.12.2026: Streams `time`, `distance`, `velocity_smooth`, `heartrate`, `altitude`, `cadence` (Lauf: je Bein, ×2 für Schritte/min), `watts` (nur mit `device_watts` echt gemessen); Intervalle in `icu_intervals` (Typ `WORK`/`RECOVERY`). Gesucht wird die Aktivität über die Startzeit (±90 s), Garmin-Aktivitäten tragen die Garmin-ID in `external_id`.
6. **Leistungswerte:** Aus den Athletendaten (Sport-Einstellungen Run: `lthr`, `max_hr`, `threshold_pace` falls gesetzt; Athlet: `icu_resting_hr`) und Wellness (`vo2max`, letzter Wert der vergangenen 90 Tage). Die HF-Zonen von Intervals.icu (7 Zonen) werden nicht übernommen, Laufwerk leitet seine Zonen weiter selbst ab. Die Athletendaten enthalten auch `icu_api_key` und dürfen deshalb nie ungefiltert weitergegeben werden. Das interne Dokument heißt weiter `garmin` (Notiz `Leistung.md`) und trägt `source: 'intervals'`. Fehlende Werte füllt weiterhin Laufwerks Schätzung. Wettkampfprognosen von Garmin entfallen; die Bestleistungen kommen aus den Aktivitäten.
7. **Plan schreiben:** `dayToGarmin` wird zu `dayToIntervals` und erzeugt die Textsyntax (`- 10m Z1 Pace`, `3x` Blöcke, `- 3m 5:00/km Pace`). Je Einheit `external_id = "lw-<nutzerkurz>-<datum>"`, Upsert über `events/bulk?upsert=true`, Löschen entfallener Einheiten über `bulk-delete` mit `external_id`. Eigene Workouts des Nutzers werden nie angefasst, weil nur Laufwerk-`external_id`s gesendet werden. Der Hash-Vergleich im Status bleibt, damit unveränderte Einheiten nicht erneut gesendet werden. Der Name behält das Präfix `LW · `.
8. **Wiederholungen und offene Dauer:** Wiederholungen werden als `Nx`-Block gesendet; „bis Lap-Taste“ bleibt nicht übertragbar und wird als Fehler gemeldet, wie heute.
9. **Abbau:** garmin-mcp, `garmin_bridge.py`, `uv`-Aufrufe, `GARMIN_*`-Variablen und die Garmin-Login-Maske werden entfernt. Bestehende Garmin-Token in `.laufwerk/garmin/` bleiben liegen und werden ignoriert. Bereits übernommene Aktivitäten und Leistungswerte bleiben im Vault.

## Risks / Trade-offs

- [Garmin-Daten über die API könnten gesperrt werden (Ankündigung Oktober 2026)] → Datei-Import bleibt; Fehlermeldung nennt die Ursache; die Quellen-Schicht kapselt Intervals.icu, sodass später eine andere Quelle (zum Beispiel Garmins persönliche API) ergänzt werden kann.
- [Pace-Ziele oder Wiederholungen kommen auf der Uhr nicht an] → vor dem Abschluss mit einem Workout mit Wiederholungen auf der Uhr prüfen (Aufgabe 8); sonst Wiederholungen ausschreiben.
- [Der Dienst ändert API oder Bedingungen] → ein Modul, ein Wrapper; Fehler werden angezeigt statt verschluckt.
- [Der Schlüssel liegt im Klartext im Vault-Ordner] → Dateirechte beschränken, Datei vom ZIP-Export und von Notiz-Sync ausschließen; im README darauf hinweisen. Verschlüsselung ist bewusst nicht Teil dieser Änderung (Annahme: lokaler Betrieb).
- [Historie kommt bei Garmin zögerlich] → Hinweis „Alte Daten herunterladen“ in Intervals.icu; Datei-Import als Ausweg.
- [Der Plan darf nur wenige Tage im Voraus gesendet werden] → vorerst `UPLOAD_DAYS` (Standard 14) beibehalten; falls Intervals.icu nur etwa eine Woche überträgt, wird das in der Praxis beobachtet und der Standardwert angepasst.

## Migration Plan

1. Neues Modul neben dem alten entwickeln und per Einstellung zuschalten, dann alte Teile entfernen.
2. Vorhandene Nutzer: Verbindungsstatus „nicht verbunden“, bisherige Daten unverändert. Nach dem Eintragen des Schlüssels werden Aktivitäten zusammengeführt (Zusammenführung über Startzeit und Dauer, damit Garmin-Altdaten keine Duplikate erzeugen).
3. Rückfall: Das Entfernen von garmin-mcp ist die letzte Aufgabe und erst nach erfolgreichem Test vorgesehen; bis dahin lässt sich zurückwechseln.

## Open Questions

- Wie weit im Voraus überträgt Intervals.icu geplante Workouts an die Garmin-Uhr?
- Gibt es eine zusätzliche Pflicht, API-Terms zu bestätigen, wenn mehrere Nutzer Laufwerk gehostet betreiben (hostet jemand Laufwerk, braucht man laut Entwickler eher OAuth)?
