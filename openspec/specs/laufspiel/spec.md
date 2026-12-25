# laufspiel Specification

## Purpose

Ein verstecktes Spiel in Laufwerk: ein Läufer auf drei Bahnen, der ausweicht, springt, rutscht und Münzen sammelt.

## Requirements

### Requirement: Spiel öffnen
Dreimal schnell hintereinander auf das Logo oben links MUST das Spiel öffnen. Ein einzelner Klick MUST weiterhin nur die Animation des Läufers zeigen.

#### Scenario: Drei Klicks
- **WHEN** der Nutzer dreimal schnell auf „Laufwerk“ drückt
- **THEN** öffnet sich das Spiel und läuft los

### Requirement: Spielregeln
Der Läufer MUST mit Wischen oder Pfeiltasten die Bahn wechseln, springen, rutschen und an Kurven und Kreuzungen abbiegen. Kurz vor einer Kurve MUST links oder rechts das Abbiegen bedeuten; wer geradeaus läuft, scheidet aus. Nach jeder Kurve MUST sich die Umgebung ändern: Stadion, Wald, Stadt, Schnee, Nacht, Tunnel, Unterwasser, Weltraum, Dschungel und Strand, nach dem Stadion in zufälliger Reihenfolge. Das Tempo MUST mit der Strecke bis zu einer Grenze steigen, und jede Strecke MUST zu schaffen sein. Punkte sind Meter plus zehn je Münze; der Rekord MUST auch nach einem Neustart der App erhalten bleiben und als Schild „Du“ an der Strecke stehen. Verschwindet die Seite aus dem Blick, MUST das Spiel pausieren.

Eine Hürde oder ein Banner MUST den Läufer nur zum Stolpern bringen, 2,5 Sekunden lang und sichtbar; stolpert er in dieser Zeit noch einmal, MUST das Spiel enden. Block, Rad, Wassergraben und eine verpasste Kurve MUST es sofort beenden.

#### Scenario: Zweimal gestolpert
- **WHEN** der Läufer eine Hürde trifft und eine Sekunde später ein Banner
- **THEN** endet das Spiel

#### Scenario: Einmal gestolpert
- **WHEN** der Läufer eine Hürde trifft und danach 2,5 Sekunden nichts
- **THEN** läuft er weiter, und die nächste Hürde bringt ihn wieder nur zum Stolpern

#### Scenario: Hindernis getroffen
- **WHEN** der Läufer gegen einen Block läuft
- **THEN** endet das Spiel mit Punkten, Strecke, Münzen und Rekord und bietet „Nochmal“ an

### Requirement: Schuhe mit Kräften
Auf der Strecke MUST der Läufer Schuhe einsammeln können, die einige Sekunden wirken: Sprungfederschuhe springen so hoch, dass man über Blöcke springen und auf ihnen laufen kann. Die Adidas Evo Pro 4 machen schneller, laufen durch Hindernisse hindurch und nehmen Kurven von allein; der Schutz MUST eine Sekunde länger halten als das Tempo. Die Restzeit MUST zu sehen sein.

#### Scenario: Schnelle Schuhe
- **WHEN** der Läufer die Adidas Evo Pro 4 einsammelt und gegen einen Block läuft
- **THEN** fliegt der Block weg und das Spiel geht weiter
