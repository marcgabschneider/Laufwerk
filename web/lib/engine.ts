// Shared training engine (same file is inlined into the UI).
// Copied from ../engine/runengine.js by `npm run ui`.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const E = require('./runengine.js');
export default E as any;

// Packed activity row format, identical to frontend/app.js (ACT_FIELDS)
export const ACT_FIELDS = ['date', 'sport', 'distance', 'duration', 'hr', 'maxHr', 'race', 'name', 'source', 'start'] as const;
export type Activity = { date: string; sport: string; distance: number; duration: number; hr: number | null; maxHr: number | null; race: boolean; name: string; source: string; start: string };
export const packAct = (a: any) => ACT_FIELDS.map(k => (k === 'distance' || k === 'duration') ? Math.round(a[k] || 0) : a[k] == null ? null : a[k]);
export const unpackAct = (r: any[]): Activity => { const a: any = {}; ACT_FIELDS.forEach((k, i) => { a[k] = r[i]; }); return a; };
