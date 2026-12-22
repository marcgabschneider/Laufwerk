# Laufwerk

Lauf-Dashboard mit KI-Coach für den eigenen Rechner: zeigt deine Läufe, erstellt mit dir einen Trainingsplan und schickt ihn auf die Uhr.

Es basiert auf Next.js und Electron. Die Trainingsdaten kommen kostenlos über [Intervals.icu](https://intervals.icu) (Garmin, Coros, Polar, Suunto und andere), der Coach läuft über dein Claude- oder ChatGPT-Abo, einen API-Schlüssel oder ein lokales Modell.

## Starten

Braucht [Node.js](https://nodejs.org) ab Version 20.

```bash
git clone https://github.com/marcgabschneider/Laufwerk.git
cd Laufwerk/web && npm install
cd ../desktop && npm install && npm start
```

Beim ersten Start wählst du deine KI und trägst deinen API-Schlüssel von Intervals.icu ein. Eine fertige App baust du in `desktop/` mit `npm run exe` (Windows) oder `npm run dmg` (Mac).

[MIT](LICENSE) · kein offizielles Produkt von Garmin oder Intervals.icu · keine medizinische Beratung
