## MODIFIED Requirements

### Requirement: Nur der eigene Rechner
Weil es keine Anmeldung gibt, MUST Laufwerk Anfragen nur über `localhost` bzw. `127.0.0.1` annehmen und Anfragen fremder Websites ablehnen. Einzige Ausnahme MUST der eingeschaltete Handy-Zugriff sein (Fähigkeit `handy-zugriff`). Einen gehosteten Betrieb gibt es nicht.

#### Scenario: Fremde Website
- **WHEN** eine andere Website im Browser des Nutzers eine Anfrage an Laufwerk auslöst
- **THEN** lehnt das System sie ab

#### Scenario: Anderer Hostname
- **GIVEN** der Handy-Zugriff ist aus
- **WHEN** eine Anfrage über einen anderen Hostnamen oder eine Netzwerkadresse kommt
- **THEN** lehnt das System sie ab
