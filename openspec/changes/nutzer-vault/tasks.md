# Tasks

## 1. Nutzerkontext in der Speicherschicht

- [x] 1.1 `store.ts`: `AsyncLocalStorage` mit dem aktuellen Nutzer, `withUser`-Helfer, Vault-Pfad `users/<id>/`, interne Dateien unter `.laufwerk/`, Fehler ohne Kontext; Katalog-Cache nach `shared/vorlagen-cache/`; Test: zwei Nutzer schreiben dasselbe Dokument und lesen nur ihr eigenes zurück, Aufruf ohne Kontext wirft
- [x] 1.2 Alle Routen unter `web/app/api/` mit `withUser` umschließen (lokal: Nutzer `local`); `/api/me` liefert die echte Nutzer-ID; prüfen: `npm test` grün, App lokal unverändert nutzbar

## 2. Notizen als Datenbank

- [x] 2.1 Abhängigkeit `yaml`; Frontmatter lesen und schreiben mit erhaltenem Abschnitt `## Notizen`, atomarem Schreiben, Lese-Cache nach Änderungszeit und Fehlerliste für ungültiges Frontmatter; Tests: Rundlauf, Notizen-Abschnitt bleibt, kaputtes Frontmatter wird gemeldet und nicht überschrieben
- [x] 2.2 Abbild `profile` ↔ `Profil.md`, `garmin` ↔ `Leistung.md`, `vorlage` ↔ `Vorlage.md` mit lesbarem Text und Links; Test: Rundlauf gleich, Max-HF im Frontmatter von Hand geändert → `getDoc('profile')` liefert neuen Wert
- [x] 2.3 Abbild `plan` ↔ `Plan.md` + `Plan/W<nn> <Datum>.md` (Einheiten mit Workout-Notation im Text, Links zu Plan und Trainingswoche), entfernte Wochen werden gelöscht; Test: Rundlauf eines echten KI-Plans, Plan löschen entfernt alle Wochen-Notizen
- [x] 2.4 Abbild `checkins` ↔ `Check-ins/<Datum>.md` und `chat` ↔ `Coach/<Datum> <Titel>.md` (Callouts je Nachricht); Test: Rundlauf inkl. mehrzeiliger Antworten mit Überschriften und Listen
- [x] 2.5 Abbild `acts-<Jahr>` ↔ `Training/<Jahr>/<Datum> <Name>.md` mit stabilem Schlüssel (Garmin-ID oder Startzeit), `acts-index` aus den Ordnern; Test: Rundlauf von 500 Aktivitäten, umbenannte Notiz wird nicht doppelt, zweites Lesen ohne Dateiinhalt-Lesen (Cache)
- [x] 2.6 `activities.ts`, `garmin.ts`, `template.ts` und Import-Route auf die neuen Pfade; prüfen: Garmin-Sync und Datei-Import legen Aktivitäts-Notizen an (bestehender `garmin.test.ts` angepasst und grün)

## 3. Erzeugte Notizen und KI-Kontext

- [x] 3.1 `knowledge.ts` erzeugt `Training/Wochen/<Jahr>-W<nn>.md` (Frontmatter km, Zeit, Läufe, Belastung, CTL/ATL/TSB am Wochenende; Links zu Aktivitäten, Planwoche, Check-ins) und `Belastung.md` (kurzfristig) mit `erzeugt: true`; `knowledge/` entfällt; Test: Wochen-Notiz verlinkt Aktivität, Planwoche und Check-in und hat die Kennzahlen der App, von Hand geänderte Belastung wird beim nächsten Import ersetzt
- [x] 3.2 Textteil von `Leistung.md` (VO₂max, Schwellen, Max/Ruhe-HF, Pace- und HF-Zonen, Prognosen, Bestleistungen mit Links) und `vo2max_verlauf` bei jedem Garmin-Abruf; Test: Werte gleich denen der App, zweiter Abruf hängt einen Verlaufspunkt an
- [x] 3.3 `Historie.md` (Umfang je Monat und Jahr, Verlauf CTL und VO₂max, Wettkämpfe, frühere Pläne, Pausen) und `Wettkämpfe/<Datum> <Distanz>.md` je Wettkampf mit Link zur Aktivität; Test mit synthetischem Verlauf über 2 Jahre: Monats- und Jahressummen stimmen, jeder Wettkampf hat eine Notiz und ist verlinkt
- [x] 3.4 `rag.ts` liest den Vault (ohne `.laufwerk/` und `Coach/`), angeheftete Abschnitte auf die neuen Notizen; `web/test/rag.test.ts` angepasst und grün, Quelle im Kontext ist der Notizname

## 4. Übernahme der Altdaten

- [x] 4.1 Übernahme beim Start nach Migrationsplan (schreiben, zurücklesen und vergleichen, erst dann Altdateien nach `sicherung-<Datum>/`, bei Abweichung abbrechen); Test mit Beispiel-Datenordner (Aktivitäten, Plan, Check-ins, Chat, Vorlage, Garmin-Werte): Vault vollständig, Sicherung vorhanden, zweiter Start ändert nichts
- [x] 4.2 Übernahme mit einer Kopie des echten Datenordners prüfen: App zeigt dieselben Werte wie vorher, Vault lässt sich in Obsidian öffnen, Graph zeigt Aktivität → Woche → Plan → Vorlage (vom Nutzer abgenommen; ersatzweise geprüft: im echten Vault lösen sich 609 von 610 Verweisen auf, offen nur `[[Plan]]` ohne aktuellen Plan)

## 5. Konten und Login

- [x] 5.1 Konten, Einladungen, Sitzungen (`konten.json`, `.auth/`): scrypt-Hash, Token-Hashes, Ablauf 7 bzw. 30 Tage, einmalige Einladung, Fehlversuch-Bremse; Tests: Einladung einlösen, zweites Einlösen abgelehnt, falsches Passwort, 6. Versuch gesperrt, Abmelden beendet Sitzung
- [x] 5.2 Skript `web/scripts/nutzer.mjs einladen <E-Mail>`; erstes Konto wird `betreiber` und übernimmt `users/local/`; `Konto.md` wird beim Anlegen und bei jeder Anmeldung neu geschrieben; prüfen: Skript gibt Link aus, nach Einlösen liegt der bisherige Vault unter `users/<id>/`, `Konto.md` enthält E-Mail und Rolle, aber keinen Hash (Test sucht nach `scrypt`/Hash-Feldern)
- [x] 5.3 Routen `/api/auth/login`, `/api/auth/logout`, `/api/auth/einladung`, Login- und Einladungsseite aus `web/app/route.ts`, `withUser` prüft die Sitzung (401 ohne); Test: Anfrage ohne Cookie → 401, mit Cookie → eigene Daten
- [x] 5.4 `proxy.ts`: lokaler Modus ohne Konten wie bisher, gehostet Hostnamen aus `LAUFWERK_HOSTS`, Cookie `Secure` bei HTTPS; Tests: fremde Website 403, unbekannter Host 403, erlaubter Host mit Sitzung 200
- [x] 5.5 Login immer erforderlich (auch lokal), offene Registrierung (`LAUFWERK_SIGNUP=invite` beschränkt auf Einladung), Anmeldeseite mit Anmelden/Registrieren; Tests: unangemeldet 401, neue E-Mail = leerer Vault, doppelte E-Mail abgelehnt, erstes Konto übernimmt lokale Daten
- [x] 5.7 Garmin pro Nutzer: Button „Mit Garmin verbinden“ (E-Mail, Passwort, Zwei-Faktor-Code) in der Startkarte, Bridge-Befehl `login`, eigener Token-Ordner und eigene Datenbank je Nutzer unter `.laufwerk/garmin/` (Betreiber behält das bisherige garmin-mcp-Setup); Test mit Fake-`uv`: Verbinden mit Code, falsche Daten abgelehnt, Verbindung nie von anderen geerbt
- [x] 5.8 ~~Garmin-Verbindung mit einem echten Garmin-Konto im Browser prüfen~~ entfällt: Garmin-Anmeldung ersetzt durch Änderung `intervals-icu-datenquelle`
- [x] 5.6 Trennungstest: zwei Konten, alle Routen (Dokumente, KI-Kontext, Vorlage, Import, ZIP) liefern nur Daten des eigenen Vaults (`auth.test.ts`; die Vorlagen-Route liefert nur öffentliche Katalogseiten, die eigene Vorlage läuft über `/api/doc`)

## 6. Export und Doku

- [x] 6.1 Vault in Oberfläche, Coach und `/api/me` nicht erwähnen, `GET /api/vault.zip` und `/api/knowledge` entfernen
- [x] 6.2 README und AI_GUIDE: Vault-Struktur, Bearbeiten in Obsidian (Frontmatter, `## Notizen`, erzeugte Notizen), gehosteter Betrieb (`LAUFWERK_HOSTS`, HTTPS-Proxy, Einladungsskript), Einschränkungen (Garmin nur Betreiber, KI des Servers für alle); `.gitignore` und `store.ts`-Kopfkommentar aktualisiert
- [x] 6.3 Gesamtprüfung: `npm test` und Build grün; lokal ohne Konten wie bisher nutzbar; gehostet mit zwei Konten auf einer Testinstanz Login, Plan erstellen, Coach, Import und ZIP-Export (vom Nutzer abgenommen; `npm test` und Build grün; „lokal ohne Konten“ entfällt seit 5.5, Anmeldung ist immer nötig)
- [x] 6.4 Anmeldung, Konten, Einladungen und gehosteten Betrieb entfernen; der Vault des ersten Kontos bleibt der des Nutzers; Tests in `user.test.ts`
