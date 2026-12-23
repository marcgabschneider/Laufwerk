import { getDoc } from './store';

export type Lang = 'de' | 'en';
/** Language of the app: chosen in the settings, else the one of the system, which the browser sends along */
export function lang(req: Request): Lang {
  let own; try { own = getDoc('profile')?.profile?.language; } catch { /* unreadable profile: the page says so itself */ }
  if (own === 'de' || own === 'en') return own;
  return /^de\b/i.test(req.headers.get('accept-language') || 'de') ? 'de' : 'en';
}

/** For the end of every system prompt; the prompts and the athlete's data stay German */
export const ANSWER_IN = { de: '', en: `

## Language
The athlete uses the app in English. Write everything they read in English: answers, summaries, workout titles, notes, exercises, phase labels, reviews. This holds although these instructions, the athlete data and earlier messages are German; translate their terms (lockerer Lauf = easy run, langer Lauf = long run, Schwelle = threshold, Steigerungen = strides, Einheit = session). Address the athlete as "you". Workout notation, tool names and JSON keys stay as they are.` };
