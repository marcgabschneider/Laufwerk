# Spec Delta

## Purpose

Speichert alle Daten eines Nutzers als Obsidian-Vault aus verlinkten Markdown-Notizen, die zugleich Datenbank der App, von Hand bearbeitbare Dokumentation und Kontext für die KI sind.

## ADDED Requirements

### Requirement: Ein Vault pro Nutzer
Jeder Nutzer MUST einen eigenen Ordner haben, der sich direkt als Obsidian-Vault öffnen lässt. Er MUST alle Daten enthalten, die die App für diesen Nutzer braucht. Interne Daten der App (z. B. Zwischenspeicher, Protokolle) MUST in einem versteckten Unterordner liegen, den Obsidian nicht anzeigt.

#### Scenario: Vault in Obsidian öffnen
- **WHEN** der Betreiber den Ordner eines Nutzers in Obsidian als Vault öffnet
- **THEN** sieht er Profil, Leistung, Plan, Wochen, Check-ins, Coach-Gespräche, Vorlage und Aktivitäten als Notizen, aber keine internen Dateien

### Requirement: Vollständiges Athletenbild
Der Vault MUST alles zeigen, was die App über den Nutzer weiß, ohne die App zu öffnen:
- Konto
- Profil
- aktuelle Leistung
- kurzfristige Belastung
- langfristige Historie
- Wettkämpfe
- jede Trainingswoche mit ihren Kennzahlen

Werte MUST dieselben sein, die die App anzeigt.

#### Scenario: Konto
- **WHEN** der Betreiber die Notiz „Konto“ eines Nutzers öffnet
- **THEN** stehen dort E-Mail, Rolle, angelegt am und letzte Anmeldung, aber kein Passwort und kein Passwort-Hash

#### Scenario: Leistung
- **WHEN** der Nutzer die Notiz „Leistung“ öffnet
- **THEN** stehen dort:
  - VO₂max, Schwellentempo und Schwellenpuls
  - Max- und Ruhe-HF
  - Pace-Zonen und HF-Zonen als Tabelle
  - Renntempo-Prognosen
  - Bestleistungen mit Datum und Link zur Aktivität

#### Scenario: Kurzfristige Belastung
- **WHEN** der Nutzer die Notiz „Belastung“ öffnet
- **THEN** stehen dort:
  - Fitness, Ermüdung und Form (CTL, ATL, TSB)
  - Akut:chronisch
  - km der letzten 7 Tage und Schnitt über 4 und 12 Wochen
  - Intensitätsverteilung
  - die Trainings der letzten 7 Tage mit Links

#### Scenario: Langfristige Historie
- **WHEN** der Nutzer die Notiz „Historie“ öffnet
- **THEN** stehen dort:
  - Umfang je Monat und je Jahr
  - der Verlauf von Fitness und VO₂max
  - alle Wettkämpfe mit Zeit und Link
  - frühere Pläne
  - Pausen und Regenerationsphasen

#### Scenario: Wettkampf
- **GIVEN** eine Aktivität ist als Wettkampf erkannt oder markiert
- **WHEN** der Vault geschrieben wird
- **THEN** gibt es eine Wettkampf-Notiz mit Distanz, Zeit, Pace, Puls, Platz im Trainingsverlauf und Link zur Aktivität, und die Historie verlinkt sie

#### Scenario: Kennzahlen je Woche
- **WHEN** der Nutzer eine Trainingswochen-Notiz öffnet
- **THEN** stehen im Frontmatter km, Zeit, Anzahl Läufe, Belastung, Fitness, Ermüdung und Form am Wochenende, so dass sich der Verlauf in Obsidian abfragen lässt

### Requirement: Notizen sind die Datenbank
Profil, Leistungswerte, Plan, Planwochen, Check-ins, gewählte Vorlage, Coach-Gespräche und Aktivitäten MUST als Markdown-Notizen mit Frontmatter gespeichert werden. Die App MUST diese Notizen als einzige Quelle lesen und schreiben; es MUST keine zweite Kopie derselben Daten in anderen Dateien geben.

#### Scenario: Plan erstellt
- **WHEN** der Nutzer in der App einen Plan erstellt
- **THEN** liegen eine Plan-Notiz und je Woche eine Wochen-Notiz im Vault, und die App zeigt nach einem Neustart denselben Plan aus diesen Notizen

#### Scenario: Aktivität importiert
- **WHEN** eine Aktivität importiert oder synchronisiert wird
- **THEN** liegt sie als eigene Notiz mit Datum, Sport, Strecke, Zeit, Puls und Belastung im Frontmatter im Vault

### Requirement: Verlinkter Graph
Notizen MUST über Wikilinks verbunden sein, so dass Obsidian die Zusammenhänge als Graph zeigt:
- Aktivität → Trainingswoche
- Planwoche → Plan
- Plan → Vorlage
- Check-in → Trainingswoche
- Wettkampf → Aktivität
- Konto → Profil
- Profil → Leistung, Belastung, Historie und Plan

#### Scenario: Von der Aktivität zum Plan
- **GIVEN** am 09.12. war ein Intervalltraining geplant und wurde gelaufen
- **WHEN** der Nutzer die Aktivitäts-Notiz in Obsidian öffnet
- **THEN** führt ein Link zur Trainingswoche, von dort zur Planwoche und weiter zum Plan und zur Vorlage

### Requirement: Bearbeiten von Hand
Ändert jemand in Obsidian einen Wert im Frontmatter einer Daten-Notiz, MUST die App diesen Wert beim nächsten Lesen übernehmen. Freier Text im Abschnitt „Notizen“ einer Notiz MUST beim Schreiben durch die App erhalten bleiben. Eine Notiz mit ungültigem Frontmatter MUST die App nicht überschreiben, sondern als fehlerhaft melden.

#### Scenario: Max-HF in Obsidian geändert
- **WHEN** der Betreiber im Profil die Max-HF von 195 auf 198 ändert
- **THEN** zeigt die App beim nächsten Laden 198 und rechnet Zonen damit

#### Scenario: Eigene Notizen bleiben
- **GIVEN** in der Plan-Notiz steht unter „Notizen“ ein eigener Text
- **WHEN** der Nutzer in der App eine Einheit verschiebt
- **THEN** ist der eigene Text danach unverändert vorhanden

#### Scenario: Kaputtes Frontmatter
- **GIVEN** das Frontmatter einer Check-in-Notiz ist durch eine Bearbeitung ungültig
- **WHEN** die App die Check-ins lädt
- **THEN** lädt sie die übrigen Check-ins, meldet die fehlerhafte Notiz und überschreibt sie nicht

### Requirement: Lesbar für Menschen und KI
Jede Daten-Notiz MUST unter dem Frontmatter eine lesbare Darstellung ihres Inhalts haben (z. B. Zonen-Tabelle, Einheiten der Woche in Worten und Workout-Notation). Coach und Planer MUST ihren Kontext aus dem Vault des Nutzers beziehen.

#### Scenario: Coach liest den Vault
- **WHEN** der Nutzer den Coach etwas zu seiner letzten Woche fragt
- **THEN** stammt der Kontext der KI aus den Notizen seines Vaults, mit der Notiz als Quelle

### Requirement: Abgeleitete Notizen
Notizen, die die App aus anderen Daten berechnet (Konto, Belastung, Historie, Wettkämpfe, Wochenübersichten), MUST als „erzeugt“ gekennzeichnet sein und bei jeder Datenänderung neu erzeugt werden. Änderungen von Hand an diesen Notizen MUST die App nicht übernehmen.

#### Scenario: Erzeugte Notiz bearbeitet
- **GIVEN** jemand ändert in der Belastungs-Notiz einen Wert
- **WHEN** eine neue Aktivität importiert wird
- **THEN** ist die Belastungs-Notiz neu berechnet, und der geänderte Wert ist ersetzt

### Requirement: Übernahme der Altdaten
Beim ersten Start mit dieser Version MUST das System vorhandene Daten aus dem bisherigen Datenordner (Profil, Plan, Check-ins, Coach-Verlauf, Vorlage, Garmin-Leistungswerte, Aktivitäten) vollständig in den Vault des ersten Nutzers übernehmen. Die Altdateien MUST danach unverändert in einem Sicherungsordner liegen.

#### Scenario: Bestehende lokale Installation
- **GIVEN** ein Datenordner mit 120 Aktivitäten, einem Plan und 30 Check-ins
- **WHEN** Laufwerk in dieser Version startet
- **THEN** enthält der Vault 120 Aktivitäts-Notizen, den Plan mit allen Wochen und 30 Check-in-Notizen, und die App zeigt dieselben Werte wie vorher

### Requirement: Vault nur im Hintergrund
Oberfläche und Coach MUST den Vault, seine Dateien und seinen Speicherort nicht von sich aus erwähnen. Es MUST NOT einen Download des Vaults geben. Fehlerhafte Notizen MUST im Server-Log stehen.

#### Scenario: Einstellungen
- **WHEN** ein Nutzer die Einstellungen öffnet
- **THEN** sieht er weder Speicherort noch Download noch Dateinamen

#### Scenario: Wochenrückblick
- **WHEN** der Coach ein Fazit gespeichert hat
- **THEN** nennt er Urteil und Schwerpunkte, aber keinen Ablageort
