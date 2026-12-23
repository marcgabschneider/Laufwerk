# nutzer-konten Specification

## Purpose

Regelt, dass Laufwerk eine Anwendung für eine Person auf dem eigenen Rechner ist: ohne Konto und Anmeldung, und nur von diesem Rechner und dem eigenen Handy aus erreichbar.

## Requirements

### Requirement: Keine Anmeldung
Laufwerk MUST beim Öffnen direkt die Daten des Nutzers zeigen, ohne Konto, E-Mail oder Passwort. Daten aus früheren Versionen mit Konten MUST erhalten bleiben: Der Vault des ersten Kontos ist der des Nutzers.

#### Scenario: Erster Start
- **WHEN** jemand Laufwerk zum ersten Mal öffnet
- **THEN** kommt er ohne Anmeldung direkt zum Startbildschirm (Fähigkeit `erststart`)

#### Scenario: Daten aus der Zeit mit Konten
- **GIVEN** ein Datenordner mit einem früher angelegten Konto
- **WHEN** der Nutzer Laufwerk öffnet
- **THEN** sieht er seine bisherigen Aktivitäten, seinen Plan und sein Profil

#### Scenario: Kontendatei unlesbar
- **WHEN** die frühere Kontendatei vorhanden, aber beschädigt ist
- **THEN** meldet Laufwerk einen Fehler, statt ein leeres Laufwerk zu zeigen

### Requirement: Nur der eigene Rechner
Weil es keine Anmeldung gibt, MUST Laufwerk Anfragen nur über `localhost` bzw. `127.0.0.1` annehmen und Anfragen fremder Websites ablehnen. Einzige Ausnahme MUST der eingeschaltete Handy-Zugriff sein (Fähigkeit `handy-zugriff`). Einen gehosteten Betrieb gibt es nicht.

#### Scenario: Fremde Website
- **WHEN** eine andere Website im Browser des Nutzers eine Anfrage an Laufwerk auslöst
- **THEN** lehnt das System sie ab

#### Scenario: Anderer Hostname
- **GIVEN** der Handy-Zugriff ist aus
- **WHEN** eine Anfrage über einen anderen Hostnamen oder eine Netzwerkadresse kommt
- **THEN** lehnt das System sie ab

### Requirement: Datenquelle verbinden
Der Nutzer MUST seine Datenquelle verbinden können; wie das geschieht, regelt die Fähigkeit `datenquelle-intervals`. Einen Import einzelner Dateien (FIT, GPX, CSV) MUST die Oberfläche nicht anbieten.

#### Scenario: Ohne Verbindung
- **GIVEN** es ist keine Datenquelle verbunden
- **WHEN** der Nutzer die Einstellungen öffnet
- **THEN** kann er Intervals.icu verbinden und sieht keinen Dateiimport
