**[Website](https://marcgabschneider.github.io/Laufwerk/)** · **[Download](https://github.com/marcgabschneider/Laufwerk/releases/latest)**

# Laufwerk

A running dashboard with an AI coach for your own computer: it shows your runs, builds a training plan with you and sends the workouts to your watch. The app speaks German and English (English from the next version on).

It is built with Next.js and Electron. Training data comes for free from [Intervals.icu](https://intervals.icu) (Garmin, Coros, Polar, Suunto and others). The coach uses your own ChatGPT, Claude or Gemini account.

## Getting started

Download the app for Mac or Windows, open it and follow the three steps on the start screen.

Or run it from source with [Node.js](https://nodejs.org) 20 or newer:

```bash
git clone https://github.com/marcgabschneider/Laufwerk.git
cd Laufwerk/web && npm install
cd ../desktop && npm install && npm start
```

[MIT](LICENSE) · not an official product of Garmin or Intervals.icu · not medical advice
