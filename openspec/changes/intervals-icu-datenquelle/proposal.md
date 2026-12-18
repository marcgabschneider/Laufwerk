# Proposal

## Why

Die Garmin-Anbindung über garmin-mcp (inoffizielle Anmeldung mit Passwort) hat sich in der Praxis als unzuverlässig erwiesen: Garmin/Cloudflare sperrt die IP nach wenigen Anmeldeversuchen (Error 1015), der Download holt nur etwa eine Aktivität pro Minute, und die Anbindung unterstützt nur Garmin. Intervals.icu bietet kostenlos eine dokumentierte REST-API und verbindet selbst Garmin, Coros, Strava, Polar, Suunto, Wahoo u. a. In einem Test mit dem eigenen Konto kamen Aktivitäten per API an, und ein per API angelegtes Workout mit Pace-Ziel erschien in Garmin Connect.

## What Changes

- **BREAKING**: garmin-mcp, `web/scripts/garmin_bridge.py`, die Abhängigkeit von `uv` und Python sowie die Garmin-Anmeldemaske (E-Mail, Passwort, Zwei-Faktor) entfallen.
- Neue Datenquellen-Schicht auf Basis der Intervals.icu-API: Nutzer legen dort selbst ein Konto an, verbinden ihre Quelle (Garmin, Coros, Strava, Apple Watch über Zwischendienste …), erzeugen einen API-Schlüssel und tragen Athleten-ID und Schlüssel im Laufwerk-Frontend ein.
- Der Schlüssel wird pro Nutzer gespeichert, nicht in `.env.local`, und nie an den Browser zurückgegeben.
- Lesen: Aktivitätsliste, Details einer Aktivität (Runden, km-Splits, Kurven), Leistungswerte (Schwellen, Max-/Ruhe-HF, VO₂max, soweit vorhanden).
- Schreiben: der Trainingsplan wird als Workouts in den Intervals.icu-Kalender geschrieben (Upsert über `external_id`, Pace-Ziele in der Textsyntax, Löschen beim Ersetzen). Die Weitergabe an die Uhr übernimmt Intervals.icu.
- Der Datei-Import (FIT, GPX, CSV) bleibt unverändert.
- Einstellungen, Statusanzeige und `/api/me` zeigen die Verbindung zu Intervals.icu statt zu Garmin.

## Capabilities

### New Capabilities
- `datenquelle-intervals`: Verbindung eines Nutzers mit Intervals.icu (persönlicher API-Schlüssel), Lesen von Aktivitäten und Leistungswerten, Schreiben des Plans als Workouts, Fehler- und Ratenbegrenzung.

### Modified Capabilities

Keine hinterlegte Hauptspezifikation ändert sich. Die noch nicht archivierte Änderung `nutzer-vault` enthält die Anforderung „Garmin pro Nutzer verbinden“ (Delta in `nutzer-konten`); diese Anforderung wird durch `datenquelle-intervals` ersetzt und MUSS vor oder beim Archivieren angepasst werden.

## Impact

- Code: `web/lib/garmin.ts` (ersetzt durch eine Intervals-Anbindung), `web/app/api/garmin/*` (umbenannt zu einer Datenquellen-Route), `web/app/api/me/route.ts`, `frontend/app.js` und `app.html` (Verbindungsmaske, Sync-Button, Texte), `web/lib/knowledge.ts` (Quelle der Leistungswerte), `web/lib/vault.ts` (Ablage des Schlüssels), `start.sh`, `README.md`, `AI_GUIDE.md`.
- Entfernt: `web/scripts/garmin_bridge.py`, garmin-mcp-Installation und `uv` aus der Installationsanleitung.
- Abhängigkeiten: Intervals.icu (Dienst, kostenlos nach heutigem Stand, Ratenlimit 5000 Anfragen/Tag, 2500/15 min, 10/s je Schlüssel).
- Risiken: Der Entwickler von Intervals.icu hat im Oktober 2026 angekündigt, dass der API-Zugriff auf Garmin-Daten eingeschränkt werden könnte; Garmin liefert Historie nur zögerlich. Einheiten mit Wiederholungen wurden auf der Uhr noch nicht getestet.
