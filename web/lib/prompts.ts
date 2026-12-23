import fs from 'fs';
import path from 'path';
import { sharedPath } from './store';
import E from './engine';
import { ANSWER_IN, type Lang } from './lang';

const DOW = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

/** System prompts live in web/prompts/*.md; a copy in data/shared/prompts/ overrides them */
export function loadPrompt(name: string) {
  for (const p of [sharedPath('prompts', name + '.md'), path.join(process.cwd(), 'prompts', name + '.md')]) {
    try { return fs.readFileSync(p, 'utf8'); } catch { /* next */ }
  }
  return '';
}
export function renderPrompt(name: string, context: string, lang: Lang = 'de') {
  const today = E.isoDate(new Date());
  return (loadPrompt(name)
    .replace(/{{DATUM}}/g, today)
    .replace(/{{WOCHENTAG}}/g, DOW[E.dowMon(today)])
    .replace(/{{TRAININGSPLANUNG}}/g, loadPrompt('trainingsplanung'))
    .replace(/{{DISTANZEN}}/g, loadPrompt('distanzen'))
    .replace(/{{EINHEITEN}}/g, loadPrompt('einheiten'))
    .replace(/{{UMFANG}}/g, loadPrompt('umfang'))
    .replace(/{{WORKOUT_NOTATION}}/g, loadPrompt('workout-notation'))
    .replace(/{{KONTEXT}}/g, context || '(noch keine Daten)')
    .replace(/{{SPRACHE}}/g, lang === 'en' ? 'Englisch' : 'Deutsch, Du-Form')) + ANSWER_IN[lang];
}
