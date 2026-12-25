# handy-zugriff Specification

## Purpose

Macht Laufwerk auf dem eigenen Handy nutzbar, während es auf dem Rechner läuft, auch wenn mehrere Geräte offen sind.

## Requirements

### Requirement: Zugriff über das eigene Tailscale-Konto
Der Nutzer MUST Laufwerk auf seinem Rechner so starten können, dass sein Handy es über sein privates Tailscale-Netz öffnet. Das System MUST dabei nur Anfragen annehmen, die über den Namen dieses Rechners und mit dem Tailscale-Konto des Nutzers kommen. Mit dem Beenden MUST der Zugriff enden.

#### Scenario: Eigenes Handy
- **GIVEN** Laufwerk läuft mit Handy-Zugriff
- **WHEN** der Nutzer die angezeigte Adresse am Handy mit seinem Konto öffnet
- **THEN** sieht er sein Laufwerk und kann es wie am Rechner nutzen

#### Scenario: Fremdes Konto
- **WHEN** eine Anfrage ohne Tailscale-Konto oder mit einem anderen Konto kommt
- **THEN** lehnt das System sie ab

#### Scenario: Tailscale fehlt
- **WHEN** Tailscale nicht installiert oder nicht angemeldet ist
- **THEN** startet der Handy-Zugriff nicht und die Meldung nennt den nächsten Schritt

### Requirement: Mehrere offene Geräte
Ist Laufwerk auf mehreren Geräten offen, MUST NOT ein Gerät mit veraltetem Stand Profil, Plan, Einheiten, Check-ins oder Chats überschreiben.

#### Scenario: Veralteter Stand
- **GIVEN** am Rechner wurde der Plan geändert, während das Handy den alten Plan zeigt
- **WHEN** der Nutzer am Handy eine Einheit ändert
- **THEN** bleibt die Änderung vom Rechner erhalten, und das Handy erklärt das und lädt den neuen Stand

#### Scenario: Rückkehr zum Gerät
- **WHEN** der Nutzer zu einem Gerät zurückkehrt und dort nichts ausfüllt
- **THEN** zeigt es die Änderungen des anderen Geräts

### Requirement: Herunterziehen aktualisiert
Zieht der Nutzer am Handy die Seite von ganz oben nach unten, MUST Laufwerk neue Aktivitäten holen und danach alles neu laden. Ungesendetes und laufende KI-Antworten MUST NOT dabei verloren gehen.

#### Scenario: Herunterziehen
- **WHEN** der Nutzer die Seite nach unten zieht und loslässt
- **THEN** sieht er den neuesten Stand im selben Reiter

#### Scenario: Nicht erreichbar
- **WHEN** der Rechner dabei nicht antwortet
- **THEN** bleibt die Seite stehen und eine Meldung nennt den Grund

### Requirement: Bedienung am Handy
Auf schmalen Bildschirmen MUST jedes Feld und jeder Knopf in die Breite passen, auch die Datumsfelder am iPhone. Das System MUST die Seite hinter einem offenen Fenster stillhalten und Chat und Fenster über der Tastatur enden lassen. Die Zurück-Taste MUST zuerst schließen, was offen ist, dann zur Übersicht führen und erst danach Laufwerk verlassen.

#### Scenario: Zurück aus einer Einheit
- **GIVEN** am Handy ist im Plan eine Einheit geöffnet
- **WHEN** der Nutzer zurück tippt oder wischt
- **THEN** schließt sich die Einheit und der Plan steht an derselben Stelle

### Requirement: Kalender und Plan am Handy
Auf schmalen Bildschirmen MUST der Kalender den ganzen Monat mit sieben Spalten zeigen und der Plan jeden Tag der Woche, auch Tage ohne Einheit. Der Nutzer MUST eine Einheit in beiden Ansichten verschieben können, indem er sie gedrückt hält und auf einen anderen Tag zieht. Kurzes Wischen MUST weiter nur scrollen, Tippen MUST die Einheit öffnen. Es MUST gelten, was auch für das Ziehen mit der Maus gilt: Auf einem Tag mit Einheit tauschen beide, vergangene und gelaufene Tage und das Rennen bleiben stehen.

#### Scenario: Auf einen Ruhetag ziehen
- **GIVEN** der Plan ist am Handy im Kalender oder unter Plan geöffnet
- **WHEN** der Nutzer eine Einheit gedrückt hält und auf einem Ruhetag loslässt
- **THEN** steht die Einheit an diesem Tag und der alte Tag ist frei

#### Scenario: Ziel liegt außerhalb des Bildschirms
- **WHEN** der Nutzer eine gehaltene Einheit an den oberen oder unteren Rand zieht
- **THEN** läuft die Seite mit, bis er auf einem Tag loslässt
