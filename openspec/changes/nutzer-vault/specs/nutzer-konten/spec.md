# Spec Delta

## Purpose

Regelt, wer ein zentral gehostetes Laufwerk nutzen darf: Registrierung und Login mit E-Mail und Passwort (Einladung optional), und dass jeder Nutzer nur seine eigenen Daten sieht und ändert.

## ADDED Requirements

### Requirement: Registrierung und Einladung
Jeder MUST sich mit E-Mail und Passwort selbst registrieren können, sofern der Betreiber das nicht per Einstellung auf „nur mit Einladung“ beschränkt hat. Eine Registrierung MUST ein Konto mit eigenem, leerem Vault anlegen und den Nutzer anmelden. Eine E-Mail MUST höchstens einmal registriert werden. Zusätzlich MUST der Betreiber Einladungen erzeugen können (einmalig nutzbar, 7 Tage gültig); eine Einladung für eine bekannte E-Mail setzt das Passwort neu und behält den Vault.

#### Scenario: Neue E-Mail
- **WHEN** jemand sich mit einer noch unbekannten E-Mail und einem Passwort registriert
- **THEN** besteht ein Konto mit leerem Vault, und der Nutzer ist angemeldet

#### Scenario: Bekannte E-Mail
- **WHEN** jemand sich mit einer bereits registrierten E-Mail registrieren will
- **THEN** lehnt das System ab, ohne das bestehende Konto zu ändern

#### Scenario: Nur mit Einladung
- **GIVEN** der Betreiber hat die Registrierung auf Einladung beschränkt
- **WHEN** jemand ohne Einladung sich registrieren will
- **THEN** lehnt das System ab

#### Scenario: Einladung zweimal benutzt
- **WHEN** jemand einen bereits benutzten oder abgelaufenen Einladungslink öffnet
- **THEN** lehnt das System ab und legt kein Konto an

### Requirement: Anmeldung mit E-Mail und Passwort
Nutzer MUST sich mit E-Mail und Passwort anmelden. Passwörter MUST nur als sicherer Hash gespeichert werden und mindestens 10 Zeichen haben. Nach erfolgreicher Anmeldung MUST die Sitzung 30 Tage gelten, bis zur Abmeldung.

#### Scenario: Richtige Daten
- **WHEN** ein Nutzer seine E-Mail und sein Passwort eingibt
- **THEN** ist er angemeldet und sieht seine eigenen Daten

#### Scenario: Falsches Passwort
- **WHEN** ein Nutzer ein falsches Passwort eingibt
- **THEN** bleibt er abgemeldet, und die Meldung verrät nicht, ob die E-Mail existiert

#### Scenario: Abmelden
- **WHEN** die Sitzung über `POST /api/auth/logout` beendet wird (die Oberfläche hat keinen Knopf dafür)
- **THEN** ist die Sitzung beendet, und jede weitere Anfrage verlangt eine neue Anmeldung

### Requirement: Schutz vor Durchprobieren
Das System MUST wiederholte Fehlversuche bei der Anmeldung bremsen: nach 5 Fehlversuchen für dieselbe E-Mail oder dieselbe Adresse innerhalb von 15 Minuten MUST es weitere Versuche für 15 Minuten ablehnen.

#### Scenario: Zu viele Fehlversuche
- **GIVEN** für anna@example.org gab es in 15 Minuten 5 falsche Passwörter
- **WHEN** ein sechster Versuch kommt, auch mit dem richtigen Passwort
- **THEN** lehnt das System ihn mit dem Hinweis ab, es später erneut zu versuchen

### Requirement: Getrennte Daten je Nutzer
Jede Anfrage MUST ausschließlich auf den Vault des angemeldeten Nutzers zugreifen. Ohne gültige Sitzung MUST das System außer Login und Einladung nichts ausliefern.

#### Scenario: Fremde Daten
- **GIVEN** Anna und Ben haben Konten
- **WHEN** Anna ihren Plan, ihre Aktivitäten oder den Coach abruft
- **THEN** stammen alle Daten und der gesamte KI-Kontext nur aus Annas Vault

#### Scenario: Nicht angemeldet
- **WHEN** eine Anfrage ohne gültige Sitzung Daten abruft
- **THEN** antwortet das System mit „nicht angemeldet“ und liefert keine Daten

### Requirement: Gehosteter Betrieb
Im gehosteten Betrieb MUST das System Anfragen nur über die konfigurierten Hostnamen annehmen und Anfragen fremder Websites ablehnen. Sitzungs-Cookies MUST für fremde Websites unzugänglich sein und bei HTTPS nur über HTTPS gesendet werden.

#### Scenario: Fremde Website
- **WHEN** eine andere Website im Browser eines angemeldeten Nutzers eine Anfrage an Laufwerk auslöst
- **THEN** lehnt das System sie ab

#### Scenario: Unbekannter Hostname
- **WHEN** eine Anfrage über einen nicht konfigurierten Hostnamen kommt
- **THEN** lehnt das System sie ab

### Requirement: Anmeldung immer erforderlich
Laufwerk MUST beim Öffnen immer eine Anmeldung verlangen, auch beim lokalen Betrieb. Die Anmeldung MUST im Browser gespeichert bleiben (30 Tage), so dass derselbe Browser nicht erneut fragt. Das erste Konto MUST Betreiber werden und die bisherigen lokalen Daten übernehmen.

#### Scenario: Öffnen ohne Sitzung
- **WHEN** jemand Laufwerk ohne gültige Sitzung öffnet
- **THEN** sieht er nur die Anmeldeseite mit Anmelden und Registrieren

#### Scenario: Erstes Konto
- **GIVEN** es gibt noch kein Konto und alte lokale Daten
- **WHEN** sich der erste Nutzer registriert
- **THEN** gehören ihm die bisherigen Daten

### Requirement: Datenquelle pro Nutzer verbinden
Jeder Nutzer MUST seine eigene Datenquelle verbinden können; wie das geschieht, regelt die Fähigkeit `datenquelle-intervals` (Intervals.icu mit persönlichem API-Schlüssel, ersetzt die frühere Garmin-Anmeldung mit Passwort). Nutzer ohne Verbindung MUST Dateien (FIT, GPX, CSV) importieren können.

#### Scenario: Neuer Nutzer verbindet seine Datenquelle
- **GIVEN** ein neu registrierter Nutzer mit leerem Laufwerk
- **WHEN** er seinen Intervals.icu-API-Schlüssel einträgt
- **THEN** ist die Quelle mit seinem Konto verbunden und seine Aktivitäten werden geladen

#### Scenario: Getrennte Verbindungen
- **GIVEN** Anna hat ihre Datenquelle verbunden und Ben nicht
- **WHEN** Ben die Synchronisierung auslöst
- **THEN** meldet Laufwerk „nicht verbunden“ und greift nie auf Annas Daten zu

#### Scenario: Ohne Verbindung
- **GIVEN** ein Nutzer ohne Datenquelle
- **WHEN** er FIT-, GPX- oder CSV-Dateien importiert
- **THEN** erscheinen die Aktivitäten in seinem Laufwerk

