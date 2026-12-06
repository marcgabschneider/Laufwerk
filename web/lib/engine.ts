// Shared training engine (same file is inlined into the UI).
// Copied from ../engine/runengine.js by `npm run ui`.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const E = require('./runengine.js');
export default E as any;

export type Activity = { date: string; sport: string; distance: number; duration: number; hr: number | null; maxHr: number | null; race: boolean; name: string; source: string; start: string };
