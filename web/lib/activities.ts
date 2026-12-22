import { getDoc, setDoc, activityYears } from './store';
import E, { Activity } from './engine';
import { rebuildKnowledge } from './knowledge';

export function loadActivities(): Activity[] {
  const out: Activity[] = [];
  for (const y of activityYears()) (getDoc(`acts-${y}`)?.rows || []).forEach((r: any) => out.push(E.unpackAct(r)));
  return out.sort((a, b) => (a.start || a.date) < (b.start || b.date) ? -1 : 1);
}

/** Merge new activities into the activity notes, then refresh the knowledge base; returns how many are new */
export const mergeAndStore = (incoming: Activity[]): number => mergeActivitiesAndStore(incoming).added;
export function mergeActivitiesAndStore(incoming: Activity[]): { added: number; updated: number } {
  const { activities, added, updated } = E.mergeActivities(loadActivities(), incoming);
  const byYear: Record<string, Activity[]> = {};
  activities.forEach((a: Activity) => { (byYear[a.date.slice(0, 4)] ||= []).push(a); });
  if (added || updated) for (const [y, list] of Object.entries(byYear)) setDoc(`acts-${y}`, { rows: list.map(E.packAct) });
  if (!getDoc('profile')) setDoc('profile', { profile: { daysPerWeek: null, longRunDay: 6, efforts: [], history: [] }, updatedAt: new Date().toISOString() });
  rebuildKnowledge();
  return { added, updated };
}
