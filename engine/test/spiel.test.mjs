import test from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'module';
const { make, act, step, points } = createRequire(import.meta.url)('../../frontend/spiel.js');
const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
/** sees only what stands in front, like a player: next row, the lane that is open, jump, slide or turn at the last moment */
function bot(g) {
  const k = g.corner; if (k.z - g.dist < g.speed * 0.5 && !k.go) act(g, k.dirs[0] < 0 ? 'left' : 'right');
  const things = g.things.filter(o => !/coin|mark|spring|evo/.test(o.kind) && !o.smash), rows = [...new Set(things.filter(o => o.z + o.len * (o.kind === 'ditch') + 0.3 > g.dist).map(o => o.z))].sort((a, b) => a - b); if (!rows.length || rows[0] > k.z) return;
  const row = things.filter(o => o.z === rows[0]), at = l => row.find(o => o.lane === l), rank = l => ({ block: 9, bike: 9, low: 1, high: 1, ditch: 1 }[at(l)?.kind] || 0) + Math.abs(l - g.lane) / 10, to = [-1, 0, 1].sort((a, b) => rank(a) - rank(b))[0], secs = (rows[0] - g.dist) / g.speed;
  if (to !== g.lane) act(g, to < g.lane ? 'left' : 'right');
  else if (at(to)?.kind === 'low' && secs < 0.27 && secs > 0) act(g, 'up'); else if (at(to)?.kind === 'ditch' && secs < 0.12 && secs > 0) act(g, 'up'); else if (at(to)?.kind === 'high' && secs < 0.25 && !g.slide) act(g, 'down');
}
test('every track can be run: a player who sees the next row gets 5 km far at full speed, around corners and with every power', () => {
  const seen = new Set(), powers = new Set(); let turns = 0;
  for (let s = 1; s <= 25; s++) { const g = make(seeded(s * 7919)); while (g.dist < 5000 && !g.over) { bot(g); step(g, 1 / 60); g.things.forEach(o => seen.add(o.kind)); if (g.t < g.spring) powers.add('spring'); if (g.t < g.evo) powers.add('evo'); } assert.ok(!g.over, `game ${s} ended at ${Math.round(g.dist)} m, corner at ${Math.round(g.corner.z)}, y ${g.y}, ${JSON.stringify(g.things.filter(o => Math.abs(o.z - g.dist) < 9 && o.kind !== 'coin'))}`); assert.ok(g.coins > 20 && g.speed > 23.5 && !g.stumble); assert.equal(points(g), Math.floor(g.dist) + 10 * g.coins); turns += g.turns; }
  assert.deepEqual([...seen].sort(), ['bike', 'block', 'coin', 'ditch', 'evo', 'high', 'low', 'spring']); assert.equal(powers.size, 2); assert.ok(turns > 25 * 15);
});
const alone = (kind, o = {}) => { const g = make(() => 0.99); g.next = 1e9; g.things = [{ kind, lane: 0, z: 20, len: { block: 7, ditch: 2.6 }[kind] || 0.3, ...o }]; return g; };
test('obstacles: they end the game, jumping and sliding help, no way into the side of a block', () => {
  const run = (kind, what, at = 3) => { const g = alone(kind); while (g.dist < 40 && !g.over) { if (what && 20 - g.dist < at) { act(g, what); what = ''; } step(g, 1 / 60); } return g.over || (g.stumble ? 'stumbles' : false); };
  assert.deepEqual([run('block'), run('block', 'up'), run('block', 'left')], [true, true, false]); assert.deepEqual([run('bike'), run('bike', 'up'), run('bike', 'right')], [true, true, false]);
  assert.deepEqual([run('low'), run('low', 'up'), run('low', 'down')], ['stumbles', false, 'stumbles']); assert.deepEqual([run('high'), run('high', 'down'), run('high', 'up')], ['stumbles', false, 'stumbles']); assert.deepEqual([run('ditch'), run('ditch', 'up', 1), run('ditch', 'down')], [true, false, true]);
  const g = alone('block', { lane: 1, z: -2 }); act(g, 'right'); assert.equal(g.lane, 0); act(g, 'left'); act(g, 'left'); assert.equal(g.lane, -1);
});
test('stumbling: hurdle or banner once is forgiven, twice within 2.5 seconds is not', () => {
  const run = (...rows) => { const g = alone('low'); g.things = rows.flatMap(([kind, z, lanes = [0]]) => lanes.map(lane => ({ kind, lane, z, len: 0.3 }))); while (g.dist < 110 && !g.over) step(g, 1 / 60); return g.over; };
  assert.equal(run(['low', 20], ['high', 35]), true); assert.equal(run(['low', 20], ['high', 70]), false); assert.equal(run(['low', 20], ['low', 60], ['low', 100]), false); assert.equal(run(['low', 20], ['block', 35]), true);
  const g = alone('low'); g.x = 0.5; g.lane = 1; g.things = [0, 1].map(lane => ({ kind: 'low', lane, z: 0.2, len: 0.3 })); step(g, 0.1); assert.ok(g.stumble && !g.over, 'two of one row count once'); assert.ok(g.speed < 9);
});
test('corners: only the way the track goes, straight on ends the game', () => {
  const run = (dirs, what) => { const g = make(() => 0.99); g.next = 1e9; g.corner = { z: 30, dirs, go: 0 }; while (g.dist < 60 && !g.over) { if (what && 30 - g.dist < 4) { act(g, what); what = ''; } step(g, 1 / 60); } return [g.over, g.turns]; };
  assert.deepEqual([run([-1]), run([-1], 'right'), run([-1], 'left'), run([1], 'right'), run([-1, 1], 'left'), run([-1, 1], 'right')], [[true, 0], [true, 0], [false, 1], [false, 1], [false, 1], [false, 1]]);
});
test('shoes: springs jump onto and over blocks, the fast ones run through everything and take corners by themselves', () => {
  let g = alone('block'); g.spring = 99; let top = 0; while (g.dist < 40 && !g.over) { if (20 - g.dist < 3 && g.y === 0 && g.dist < 20) act(g, 'up'); step(g, 1 / 60); top = Math.max(top, g.y); } assert.ok(!g.over && top > 3.5);
  for (const kind of ['block', 'bike', 'low', 'high', 'ditch']) { g = alone(kind); g.evo = 99; g.corner = { z: 60, dirs: [1], go: 0 }; while (g.t < 5) step(g, 1 / 60); assert.ok(!g.over && g.turns > 0 && g.speed > 17, kind); }
  g = alone('evo'); while (g.dist < 21) step(g, 1 / 60); assert.ok(g.evo > g.t + 5); assert.equal(g.things.length, 0);
});
test('signs: one for each high score ahead, whoever passes it has at least as many points', () => {
  for (let s = 1; s <= 10; s++) {
    const g = make(seeded(s * 104729)), seen = {}; g.rivals = [{ uid: 'a', name: 'Ben', points: 300 }, { uid: 'b', name: 'Du', points: 305 }, { uid: 'c', name: 'Eva', points: 2000 }, { uid: 'd', name: 'Far', points: 90000 }];
    while (g.dist < 2500) { bot(g); step(g, 1 / 60); assert.ok(!g.over); for (const o of g.things) if (o.kind === 'mark') { if (o.z > g.dist) seen[o.r.uid] ??= o.z - g.dist; else assert.ok(points(g) >= o.r.points, o.r.name); } }
    assert.deepEqual(Object.keys(seen), ['a', 'b', 'c']); assert.ok(Object.values(seen).every(z => z > 60), 'seen from afar: ' + Object.values(seen));
  }
});
