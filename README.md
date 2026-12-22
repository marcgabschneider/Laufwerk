# Laufwerk

Lauf-Dashboard mit KI-Coach für den eigenen Rechner: zeigt deine Läufe, erstellt mit dir einen Trainingsplan und schickt ihn auf die Uhr.

Es basiert auf Next.js und Electron. Die Trainingsdaten kommen kostenlos über [Intervals.icu](https://intervals.icu) (Garmin, Coros, Polar, Suunto und andere), der Coach läuft über dein Konto bei ChatGPT, Claude oder Gemini.

**[Zur Webseite mit Bildern und Videos](https://marcgabschneider.github.io/Laufwerk/)**

## Starten

**[App für Mac und Windows herunterladen](https://github.com/marcgabschneider/Laufwerk/releases/latest)**, öffnen und den drei Schritten auf dem Startbildschirm folgen.

Oder aus dem Quellcode, mit [Node.js](https://nodejs.org) ab Version 20:

```bash
git clone https://github.com/marcgabschneider/Laufwerk.git
cd Laufwerk/web && npm install
cd ../desktop && npm install && npm start
```

[MIT](LICENSE) · kein offizielles Produkt von Garmin oder Intervals.icu · keine medizinische Beratung
