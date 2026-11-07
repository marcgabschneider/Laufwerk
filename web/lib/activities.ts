import { getDoc, setDoc, activityYears, readJson, writeJson } from './store';
import E, { Activity } from './engine';
import { rebuildKnowledge } from './knowledge';

export function loadActivities(): Activity[] {
  const out: Activity[] = [];
  for (const y of activityYears()) (readJson<Activity[]>(`activities/${y}.json`) || []).forEach(a => out.push(a));
  return out.sort((a, b) => (a.start || a.date) < (b.start || b.date) ? -1 : 1);
}

/** Merge new activities into the year files, then refresh the knowledge base */
export function mergeAndStore(incoming: Activity[]) {
  const { activities, added } = E.mergeActivities(loadActivities(), incoming);
  const byYear: Record<string, Activity[]> = {};
  activities.forEach((a: Activity) => { (byYear[a.date.slice(0, 4)] ||= []).push(a); });
  for (const [y, list] of Object.entries(byYear)) writeJson(`activities/${y}.json`, list);
  if (!getDoc('profile')) setDoc('profile', { profile: { daysPerWeek: 5, longRunDay: 6, efforts: [], history: [] }, isDemo: false, updatedAt: new Date().toISOString() });
  rebuildKnowledge();
  return added as number;
}
