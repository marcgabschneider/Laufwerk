/* The game behind three quick clicks on the logo: three lanes, corners, jump, slide, collect, shoes with powers. make/act/step are the rules without a page, open shows them. */
(function (root) {
'use strict';
const LANE = 2, RUN = 0.65, G = 33, JUMP = 10, SPRING = { v: 21, g: 58 }, TOP = 24, WALL = 2.3; // metres and seconds; SPRING = 3.8 m high, over a block of WALL, and back on the ground before the next row
const POWER = { spring: 9, evo: 6 }, STUMBLE = 2.5; // seconds; whoever trips again while stumbling is out
const pick = (g, l) => l[Math.floor(g.rnd() * l.length)];
/** dirs: where the track goes on, -1 left, 1 right; go = what the player has chosen */
const corner = (g, from) => ({ z: from + 140 + g.rnd() * 80, dirs: pick(g, [[-1], [1], [-1, 1]]), go: 0 });
/** things: block (change lane, or jump on it with springs), bike (comes towards one), low (jump), high (slide), ditch (jump), coin, spring and evo (shoes), mark (sign);
    lane -1, 0, 1; z = metres from the start along the track, also around corners; next = where the next row stands */
function make(rnd = Math.random) {
  const g = { rnd, t: 0, dist: 0, base: 11, speed: 11, lane: 0, x: 0, y: 0, vy: 0, pull: G, slide: 0, want: -1, coins: 0, things: [], rivals: [], placed: {}, next: 45, gift: 110, spring: 0, evo: 0, stumble: 0, turns: 0, last: null, over: false };
  g.corner = corner(g, 0); g.order = LANDS.slice(1).map((_, i) => [g.rnd(), i + 1]).sort((a, b) => a[0] - b[0]).map(x => x[1]); g.order.unshift(0); return g; // starts in the stadium, then the surroundings in any order
}
const points = g => Math.floor(g.dist) + 10 * g.coins;
const safe = (g, more = 1) => g.evo > 0 && g.t < g.evo + more; // a second longer than the speed
/** what one stands on: the track or a block */
const floor = g => g.y >= WALL - 0.25 && g.things.some(o => o.kind === 'block' && !o.smash && Math.abs(g.x - o.lane) < 0.6 && o.z < g.dist + 0.4 && o.z + o.len > g.dist - 0.4) ? WALL : 0;
const jump = g => { const s = g.t < g.spring; g.vy = s ? SPRING.v : JUMP; g.pull = s ? SPRING.g : G; g.slide = 0; g.want = -1; };

function act(g, what) {
  if (g.over) return;
  if (what === 'left' || what === 'right') {
    const d = what === 'left' ? -1 : 1, k = g.corner, to = g.lane + d;
    if (k.z - g.dist < g.speed * 0.75) { if (!k.go && k.dirs.includes(d)) { k.go = d; g.lane = 0; } return; } // shortly before a corner it means turning
    if (Math.abs(to) < 2 && (safe(g, 0.6) || !g.things.some(o => (o.kind === 'block' || o.kind === 'bike') && o.lane === to && !o.smash && g.y < WALL - 0.25 && o.z < g.dist && o.z + o.len > g.dist))) g.lane = to; // no way into the side of a block
  } else if (what === 'up') { if (g.vy === 0 && g.y === floor(g)) jump(g); else g.want = g.t; }
  else if (what === 'down') { if (g.y > floor(g)) g.vy = -18; g.slide = RUN; }
}
/** One row across the track. One lane always stays open, at most with something to jump over or slide under */
function row(g) {
  const z = g.next, k = g.corner; if (z < k.z && z + 9 > k.z - g.base * 1.4) { g.next = k.z + g.base * 1.6; return; } // free before and after a corner
  const open = pick(g, [-1, 0, 1]), easy = g.dist < 120, gap = g.base * Math.max(0.85, 1.35 - g.dist / 3000), sort = easy ? 1 : g.rnd(), all = sort < 0.1 ? 'low' : sort < 0.2 ? 'high' : sort < 0.32 ? 'ditch' : '', wall = sort < 0.45 ? 'bike' : 'block';
  let len = 0;
  const arc = () => { for (let i = -2; i <= 2; i++) { const s = i * 0.11; g.things.push({ kind: 'coin', lane: open, z: z + (all === 'ditch' ? 1.3 : 0) + s * g.base, y: 1.5 - G / 2 * s * s + 0.8, len: 0 }); } }; // coins along the jump
  for (const lane of [-1, 0, 1]) {
    const r = g.rnd(), kind = all || (lane === open ? (r < 0.4 ? '' : r < 0.72 ? 'low' : 'high') : r < (easy ? 0.4 : 0.6) ? wall : r < 0.72 ? 'low' : r < 0.84 ? 'high' : '');
    if (!kind) continue;
    const o = { kind, lane, z, len: kind === 'block' ? pick(g, [1.5, 1.5, 7]) : kind === 'ditch' ? 2.6 : kind === 'bike' ? 1.6 : 0.3 }; len = Math.max(len, o.len); g.things.push(o);
    if (lane === open && (kind === 'low' || kind === 'ditch')) arc();
  }
  g.next = z + len + gap;
  if (z > g.gift) { g.things.push({ kind: pick(g, ['spring', 'evo']), lane: open, z: z + len + gap * 0.55, y: 0.9, len: 0 }); g.gift = z + 260 + g.rnd() * 140; }
  else if (g.rnd() < 0.6) for (let c = z + len + 3; c < g.next - 4 && (z > k.z || c < k.z - 4); c += 2) g.things.push({ kind: 'coin', lane: open, z: c, y: 0.8, len: 0 });
}
function turn(g, k) {
  g.x = Math.max(-1, Math.min(1, -k.go * (g.dist - k.z) / LANE)); g.lane = 0; g.last = { z: k.z, dir: k.go, t: g.t }; g.turns++; g.corner = corner(g, k.z); // whoever turns late comes out further to the side
}
function hits(g, o, z) {
  if (o.kind === 'ditch') return z < -0.3 && z + o.len > 0.3 && g.y < 0.02;
  return z < 0.4 && (o.kind === 'block' ? g.y < WALL - 0.25 : o.kind === 'bike' ? g.y < 1.7 : o.kind === 'low' ? g.y < 0.7 : !(g.slide > 0 && g.y < 0.3) && g.y < 2.4);
}
function step(g, dt) {
  for (; dt > 0 && !g.over; dt -= 1 / 120) {
    const h = Math.min(dt, 1 / 120); g.t += h; g.base = Math.min(TOP, 11 + g.dist / 110); g.speed += (g.base * (g.t < g.evo ? 1.6 : 1) - g.speed) * Math.min(1, h * 5); g.dist += g.speed * h;
    g.x += Math.max(-8 * h, Math.min(8 * h, g.lane - g.x));
    const k = g.corner, low = floor(g);
    if (g.y > low || g.vy > 0) { g.y += g.vy * h; g.vy -= g.pull * h; if (g.vy <= 0 && g.y <= low) { g.y = low; g.vy = 0; g.pull = G; if (g.want >= 0 && g.t - g.want < 0.15) jump(g); } } else if (g.slide > 0) g.slide = Math.max(0, g.slide - h);
    if (!k.go && safe(g) && g.dist > k.z - 4) { k.go = pick(g, k.dirs); g.lane = 0; } // the fast shoes take corners by themselves
    if (k.go && g.dist >= k.z) turn(g, k); else if (g.dist > k.z + 2.2) { g.over = true; break; }
    while (g.next < g.dist + 95) row(g);
    for (const r of g.rivals) { const left = r.points - points(g); if (g.placed[r.uid] || left <= 0 || left > 85) continue; g.placed[r.uid] = true; g.things.push({ kind: 'mark', lane: 9, side: Object.keys(g.placed).length % 2 ? 1 : -1, z: g.dist + left, len: 0, r }); } // points only grow: whoever passes the sign has at least as many
    for (const o of g.things) {
      const z = o.z - g.dist; if (o.gone || o.smash || z > 0.8 || z + o.len < -0.3 || Math.abs(g.x - o.lane) > 0.55) continue;
      if (o.kind === 'coin') { if (Math.abs(g.y + 0.8 - o.y) < 0.9) { o.gone = true; g.coins++; } }
      else if (POWER[o.kind]) { if (g.y < 2) { o.gone = true; g[o.kind] = g.t + POWER[o.kind]; } }
      else if (hits(g, o, z)) {
        const small = o.kind === 'low' || o.kind === 'high', left = g.stumble - g.t;
        if (!safe(g)) {
          if (!small || (left > 0 && left < STUMBLE - 0.4)) { g.over = true; break; } // two of the same row count once
          if (left <= 0) { g.stumble = g.t + STUMBLE; g.speed *= 0.55; }
        }
        if (o.kind !== 'ditch') o.smash = g.t;
      }
    }
    g.things = g.things.filter(o => !o.gone && (o.smash ? g.t - o.smash < 0.8 : o.z + o.len > g.dist - 6));
  }
}

// ---------------------------------------------------------------- picture
const FONT = 'sans-serif', FAR = 85, BACK = 4.6, SIDE = 3.3; // how far one sees, distance of the camera behind the runner, half the track
/** a new surrounding after every corner; deco = what stands beside the track */
const LANDS = [
  { sky: ['#8FC4E8', '#FBE3D3'], sun: '#FFF4D6', hill: '#9DB9A6', land: ['#86B074', '#7DA76B'], road: ['#C5532D', '#BB4C28'], line: '#FFF3EA', hedge: '#3F6F48', deco: 'tree' },
  { sky: ['#9CC7B4', '#EEF3DC'], sun: '#FCFDE9', hill: '#5E8A70', land: ['#4F7F52', '#487649'], road: ['#A77F57', '#9B734C'], line: '#D3B48D', hedge: '#2F5638', deco: 'pine' },
  { sky: ['#EE8253', '#FFDCA6'], sun: '#FFF3C4', hill: '#B98A86', land: ['#A9A59D', '#A09C94'], road: ['#4C5257', '#44494E'], line: '#F2EEE2', hedge: '#8A4B38', deco: 'house' },
  { sky: ['#A9C8DE', '#F3F7FA'], sun: '#FFFFFF', hill: '#CBDAE5', land: ['#EEF3F6', '#E1E9EF'], road: ['#9FB4C4', '#94AABB'], line: '#FFFFFF', hedge: '#5E7F8C', deco: 'pine', snow: true },
  { sky: ['#0B1230', '#4A2F68'], sun: '#F3F0DC', hill: '#1B2145', land: ['#23304A', '#1F2B43'], road: ['#343A5C', '#2E3453'], line: '#FF7A45', hedge: '#5A2F6E', deco: 'house', stars: true, night: true },
  { sky: ['#0E1013', '#1A1D22'], sun: '#1A1D22', hill: '#15181C', land: ['#24282E', '#20242A'], road: ['#3F444B', '#393E45'], line: '#F2B51D', hedge: '#8E2F22', deco: 'tunnel' },
  { sky: ['#0A6C9A', '#0B3F66'], sun: '#8FE3F2', hill: '#0A3557', land: ['#2B7C8C', '#277283'], road: ['#C9B788', '#BFAC7C'], line: '#F3E8C4', hedge: '#B5476B', deco: 'coral', bubbles: true, helmet: true },
  { sky: ['#05051A', '#2A1149'], sun: '#E9A8FF', hill: '#0A0920', land: ['#0A0920', '#0A0920'], road: ['#4B2C86', '#432777'], line: '#5FF2E3', hedge: '#2C7BE0', deco: 'rock', stars: true, helmet: true },
  { sky: ['#7FC98B', '#F4F3B0'], sun: '#FFFDE0', hill: '#2E7A45', land: ['#2F8A42', '#2A7E3B'], road: ['#8A6B45', '#80623E'], line: '#B8C36A', hedge: '#77705C', deco: 'jungle' },
  { sky: ['#37B1E8', '#D8F3FA'], sun: '#FFF6B8', hill: '#4CA7C9', land: ['#F2DDA4', '#EBD497'], road: ['#D9A66A', '#D09C60'], line: '#FFFFFF', hedge: '#E8674F', deco: 'palm', sea: true }
];
const rgb = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));
const mix = (a, b, m) => { if (Array.isArray(a)) return a.map((x, i) => mix(x, b[i], m)); const p = rgb(a), q = rgb(b); return '#' + p.map((x, i) => Math.round(x + (q[i] - x) * m).toString(16).padStart(2, '0')).join(''); };
const land = (g, i) => LANDS[g.order[Math.max(0, i) % LANDS.length]], hash = (k, n) => ((Math.sin(k * 127.1 + n * 311.7) * 43758.5453) % 1 + 1) % 1;

function paint(c, w, h, g) {
  const rush = Math.max(0, Math.min(1, (g.speed / g.base - 1) / 0.6)), F = Math.min(w * 0.72, h * 0.58) * (1 - 0.15 * rush), sky = h * 0.3, up = (h * 0.8 - sky) / (F / BACK), eye = g.x * LANE * 0.55; // the runner's feet stand at 80 % of the height
  const near = 0.6 - BACK, k = g.corner, kz = k.z - g.dist, last = g.last, lz = last ? last.z - g.dist : -1e9, since = last ? g.t - last.t : 9, dirs = k.go ? [k.go] : k.dirs;
  const phi = since < 0.4 ? -last.dir * Math.PI / 2 * (1 - since / 0.4) ** 3 : 0, sin = Math.sin(phi), cos = Math.cos(phi); // after a corner the camera comes round
  const A = land(g, g.turns - 1), B = land(g, g.turns), m = Math.min(1, since / 0.5), L = m < 1 ? Object.fromEntries(['sky', 'sun', 'hill', 'land', 'road', 'line', 'hedge'].map(n => [n, mix(A[n], B[n], m)])) : B, N = land(g, g.turns + 1);
  let bend = 0, off = null; // bend: what is drawn stands behind the next corner, which goes to the left (-1) or right (1); off: moved, for what flies away
  const cam = (x, y, z) => [(x - eye) * cos - z * sin, y, (x - eye) * sin + z * cos];
  const at = (x, y, z) => { if (off) { x += off[0]; y += off[1]; z += off[2]; } return bend ? cam(bend * (z - kz), y, kz - bend * x) : cam(x, y, z); };
  const flat = ([x, y, z]) => { const s = F / (z + BACK); return [w / 2 + x * s, sky + (up - y) * s, s]; };
  /** a surface in the world, cut off just in front of the camera */
  function face(color, ...pts) {
    const q = pts.map(p => at(...p)), out = [];
    q.forEach((a, i) => { const b = q[(i + 1) % q.length], ia = a[2] >= near, ib = b[2] >= near; if (ia) out.push(a); if (ia !== ib) { const t = (near - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]); } });
    if (out.length < 3) return; c.fillStyle = color; c.beginPath(); out.map(flat).forEach(([x, y]) => c.lineTo(x, y)); c.fill();
  }
  const wall = (color, x0, x1, y0, y1, z) => face(color, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]), side = (color, x, y0, y1, z0, z1) => face(color, [x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]), ground = (color, x0, x1, z0, z1) => { if (z1 > z0) face(color, [x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0]); };
  /** things that always face the camera: [x, y, size of a metre], or null behind it */
  const spot = (x, y, z) => { const p = at(x, y, z); return p[2] < near + 0.3 ? null : flat(p); };
  const line = (color, width, ...pts) => { c.strokeStyle = color; c.lineWidth = width; c.beginPath(); pts.forEach(([x, y]) => c.lineTo(x, y)); c.stroke(); };
  const disc = (color, x, y, r, r2 = r) => { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, Math.max(0, r), Math.max(0, r2), 0, 0, 7); c.fill(); };
  c.globalAlpha = 1; c.lineCap = c.lineJoin = 'round';

  const air = c.createLinearGradient(0, 0, 0, sky); air.addColorStop(0, L.sky[0]); air.addColorStop(1, L.sky[1]); c.fillStyle = air; c.fillRect(0, 0, w, sky + 1);
  const pan = phi * w * 0.8 + eye * 5; if (B.stars) for (let i = 0; i < 60; i++) { c.globalAlpha = m * (0.4 + 0.6 * hash(i, 3)); c.fillStyle = '#fff'; c.fillRect(hash(i, 1) * w, hash(i, 2) * sky * 0.9, 2, 2); } c.globalAlpha = 1;
  disc(L.sun, w * 0.72 - pan, sky * 0.55, Math.min(w, h) * 0.05);
  c.fillStyle = L.hill; c.beginPath(); c.moveTo(0, sky + 1); for (let x = 0; x <= w + 20; x += 20) c.lineTo(x, sky - h * 0.03 * (1.4 + Math.sin((x + pan) / 90 + g.turns) + 0.6 * Math.sin((x + pan) / 37))); c.lineTo(w, sky + 1); c.fill();
  c.fillStyle = L.land[0]; c.fillRect(0, sky, w, h - sky);
  const from = Math.floor((g.dist - 8) / 5), stripes = f => { for (let i = from; i * 5 < g.dist + FAR; i++) if (i % 2) f(i * 5 - g.dist, i * 5 + 5 - g.dist); };
  stripes((a, b) => ground(L.land[1], -70, 70, a, b));
  if (B.deco === 'rock') for (let i = 0; i < 90; i++) { c.globalAlpha = m * (0.3 + 0.6 * hash(i, 8)); c.fillStyle = i % 7 ? '#fff' : '#5FF2E3'; c.fillRect(((hash(i, 1) * w * 1.5 - pan) % w + w) % w, sky + hash(i, 9) * (h - sky), 2, 2); } c.globalAlpha = 1; // nothing below either
  if (B.sea) { c.globalAlpha = m; const surf = Math.sin(g.t * 1.6) * 0.5; ground('#2FA3CF', -200, -12 + surf, -9, FAR + 60); ground('#7FD0E8', -13.2 + surf, -12 + surf, -9, FAR + 60); ground('#FFFFFF', -12 + surf, -11.6 + surf, -9, FAR + 60); c.globalAlpha = 1; }
  // the track: what one comes from, what lies ahead, and what goes off at the next corner
  const start = Math.max(-9, lz - SIDE), end = Math.min(300, kz + SIDE);
  if (last && lz > -14) ground(L.road[0], last.dir > 0 ? -SIDE : -80, last.dir > 0 ? 80 : SIDE, lz - SIDE, lz + SIDE);
  for (const d of dirs) { bend = d; ground(N.road[0], -SIDE, SIDE, kz + SIDE - 0.1, kz + 120); for (let i = 0; i < 10; i += 2) ground(N.road[1], -SIDE, SIDE, kz + SIDE + i * 5, kz + SIDE + i * 5 + 5); for (const x of [-3.1, -1, 1, 3.1]) ground(N.line, x - 0.04, x + 0.04, kz + SIDE, kz + 120); } bend = 0;
  ground(L.road[0], -SIDE, SIDE, start, end); stripes((a, b) => ground(L.road[1], -SIDE, SIDE, Math.max(a, start), Math.min(b, end)));
  for (const x of [-3.1, -1, 1, 3.1]) ground(L.line, x - 0.04, x + 0.04, Math.max(start, lz + SIDE), kz - SIDE);
  // the wall at the corner with its arrows; behind one it still stands beside the track
  if (last && lz > -30) side(L.hedge, -last.dir * 3.7, 0, 1.4, lz - 3.7, lz + 26);
  if (kz < 160) {
    const l = dirs.includes(-1) ? -40 : -3.7, r = dirs.includes(1) ? 40 : 3.7, z = kz + 3.7; wall(L.hedge, l, r, 0, 1.4, z); if (l > -9) side(mix(L.hedge, '#000000', 0.2), l, 0, 1.4, kz - SIDE, z); if (r < 9) side(mix(L.hedge, '#000000', 0.2), r, 0, 1.4, kz - SIDE, z);
    wall('#15201C', -3.1, 3.1, 1.5, 3.7, z - 0.1); for (const d of dirs) for (let i = 0; i < 3; i++) { const x = dirs.length > 1 ? d * (0.7 + i * 0.85) : d * (i * 1.7 - 1.7), t = dirs.length > 1 ? 0.55 : 0.9, y = 2.6, q = z - 0.2, o = d * t * 0.55; face('#FF7A45', [x - o, y + t, q], [x + o * 0.2, y + t, q], [x + o * 1.6, y, q], [x + o * 0.2, y - t, q], [x - o, y - t, q], [x + o * 0.4, y, q]); }
  }

  const list = [], put = (z, x, len, draw, o, b, far = 0) => { bend = b; const p = at(x, 0, z + len); bend = 0; if (Math.max(p[2], at(x, 0, z)[2]) > near) list.push({ d: p[2] + far, z, draw, o, b }); };
  const art = { block, bike, low, high, ditch, coin, spring: shoe, evo: shoe, mark };
  for (const o of g.things) {
    let z = o.z - g.dist; if (o.kind === 'bike' && z > 0) z *= 1.5; // it comes towards one and is there when the runner is; so every track can still be run
    const b = z > kz ? (dirs.length > 1 ? null : dirs[0]) : 0; if (b === null || z > FAR) continue;
    put(z, Math.abs(o.lane) < 2 ? o.lane * LANE : o.side * 4.6, o.len, art[o.kind], o, b, o.kind === 'ditch' ? 40 : 0);
  }
  for (let i = Math.floor((g.dist - 9) / 7); i * 7 < g.dist + FAR; i++) for (const s of [-1, 1]) {
    const z0 = i * 7 - g.dist, T = z0 > kz ? N : B, z = z0 + (s > 0 && T.deco !== 'tunnel' ? 3 : 0), past = z0 > kz, b = past ? (dirs.length > 1 ? null : dirs[0]) : 0;
    if (b === null || Math.abs(z - kz) < 13 || (past && z < kz + 13) || z < lz + 11 || z < (T.deco === 'tunnel' ? -11 : -8)) continue;
    put(z, s * (T.deco === 'house' ? 6 : 7), { house: 6, tunnel: 7 }[T.deco] || 0, i % 14 === 0 && i && s > 0 && T.deco !== 'tunnel' ? sign : { tree, pine, house, tunnel, coral, rock, jungle, palm }[T.deco], { k: i, side: s, T }, b);
  }
  list.push({ d: 0, z: 0, draw: runner, o: null, b: 0 }); list.sort((a, b) => b.d - a.d || b.z - a.z);
  for (const e of list) {
    bend = e.b; c.globalAlpha = Math.max(0, Math.min(1, (FAR - e.z) / 18)); const t = e.o && e.o.smash ? g.t - e.o.smash : 0;
    if (t) { off = [(e.o.lane || (hash(e.o.z, 1) < 0.5 ? -1 : 1)) * t * 9, t * 11 - t * t * 12, t * g.speed * 1.5]; c.globalAlpha *= Math.max(0, 1 - t / 0.8); }
    e.draw(e); off = null;
  }
  bend = 0; c.globalAlpha = 1;
  if (g.t < g.stumble) { const v = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.62), a = (g.stumble - g.t) / STUMBLE * (0.45 + 0.1 * Math.sin(g.t * 14)); v.addColorStop(0, 'rgba(200,30,20,0)'); v.addColorStop(1, `rgba(200,30,20,${a.toFixed(3)})`); c.fillStyle = v; c.fillRect(0, 0, w, h); }
  if (B.snow) for (let i = 0; i < 50; i++) disc('#fff', ((hash(i, 1) * w + Math.sin(g.t + i) * 20 - pan) % w + w) % w, (hash(i, 2) * h + g.t * (60 + 90 * hash(i, 3))) % h, 1.5 + 2 * hash(i, 4));
  if (B.bubbles) for (let i = 0; i < 34; i++) { const r = 2 + 6 * hash(i, 4), x = ((hash(i, 1) * w + Math.sin(g.t * 1.5 + i) * 14 - pan) % w + w) % w, y = h - (hash(i, 2) * h + g.t * (50 + 80 * hash(i, 3))) % h; c.globalAlpha = 0.55; c.strokeStyle = '#D6F6FF'; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke(); } c.globalAlpha = 1;
  if (rush > 0.05) for (let i = 0; i < 26; i++) { const a = hash(i, 5) * 6.283, q = (g.t * 2.4 + hash(i, 6)) % 1, r = Math.max(w, h) * (0.22 + q * 0.55); c.globalAlpha = rush * 0.55 * q; line('#fff', 1 + 4 * q, [w / 2 + Math.cos(a) * r, h * 0.5 + Math.sin(a) * r], [w / 2 + Math.cos(a) * r * 1.16, h * 0.5 + Math.sin(a) * r * 1.16]); } c.globalAlpha = 1;

  function block({ z, o }) { // three bars in the colours of the logo, seen from the front, the inner side and above
    const x = o.lane * LANE, a = x - 0.85, b = x + 0.85, e = z + o.len;
    face('#5A9BEA', [a, WALL, z], [a, WALL, e], [b, WALL, e], [b, WALL, z]); if (bend || eye < a) side('#1C5CAB', a, 0, WALL, z, e); if (bend || eye > b) side('#1C5CAB', b, 0, WALL, z, e);
    wall('#2A78D6', a, b, 0, WALL, z); for (const q of [-0.42, 0, 0.42]) wall('#fff', x + q - 0.13, x + q + 0.13, 0.75, 1.6, z - 0.01);
  }
  function bike({ z, o }) { // from the front, with its lamp on
    const p = spot(o.lane * LANE, 0, z); if (!p) return; const [a, b, s] = p, sway = Math.sin(g.t * 9) * 0.05 * s;
    disc('rgba(21,32,28,.3)', a, b, 0.4 * s, 0.1 * s); line('#15201C', 0.12 * s, [a, b - 0.05 * s], [a, b - 0.65 * s]); line('#8C9692', 0.08 * s, [a, b - 0.6 * s], [a, b - 1.05 * s]); line('#15201C', 0.08 * s, [a - 0.4 * s, b - 1.08 * s], [a + 0.4 * s, b - 1.08 * s]);
    line('#C98A63', 0.12 * s, [a - 0.36 * s, b - 1.12 * s], [a - 0.24 * s + sway, b - 1.5 * s]); line('#C98A63', 0.12 * s, [a + 0.36 * s, b - 1.12 * s], [a + 0.24 * s + sway, b - 1.5 * s]); line('#7A3FA0', 0.42 * s, [a + sway, b - 1.2 * s], [a + sway, b - 1.45 * s]); disc('#C98A63', a + sway, b - 1.82 * s, 0.16 * s); disc('#F2B51D', a + sway, b - 1.9 * s, 0.19 * s, 0.13 * s); disc('#FFF7CF', a, b - 0.95 * s, 0.11 * s);
  }
  function low({ z, o }) { const x = o.lane * LANE; for (const q of [-0.8, 0.72]) wall('#15201C', x + q, x + q + 0.08, 0, 0.8, z); wall('#fff', x - 0.85, x + 0.85, 0.5, 0.82, z); for (const q of [-0.62, -0.12, 0.38]) wall('#F2B51D', x + q, x + q + 0.26, 0.5, 0.82, z); }
  function high({ z, o }) { const x = o.lane * LANE; for (const q of [-0.92, 0.84]) wall('#15201C', x + q, x + q + 0.08, 0, 2.5, z); wall('#fff', x - 0.97, x + 0.97, 1, 2.35, z); wall('#15201C', x - 0.9, x + 0.9, 1.07, 2.28, z); for (const q of [-0.5, 0, 0.5]) face('#fff', [x + q - 0.16, 1.75, z], [x + q + 0.16, 1.75, z], [x + q, 1.4, z]); }
  function ditch({ z, o }) { const x = o.lane * LANE, l = x - 1.1, r = x + 1.1; ground('#2F7FB5', l, r, z, z + o.len); ground('#7FC1E6', l, r, z + 0.5 + 0.2 * Math.sin(g.t * 3), z + 0.75 + 0.2 * Math.sin(g.t * 3)); ground('#fff', l, r, z - 0.22, z); ground('#fff', l, r, z + o.len, z + o.len + 0.12); }
  function coin({ z, o }) { const p = spot(o.lane * LANE, o.y, z); if (!p) return; const [a, b, s] = p, q = Math.abs(Math.cos(g.t * 4 + o.z)) * 0.8 + 0.2; disc('#D99512', a, b, 0.27 * s * q, 0.27 * s); disc('#FFD452', a, b, 0.2 * s * q, 0.2 * s); }
  function shoe({ z, o }) {
    const p = spot(o.lane * LANE, o.y + 0.25 + 0.12 * Math.sin(g.t * 5), z); if (!p) return; const [a, b, s] = p, evo = o.kind === 'evo', was = c.globalAlpha;
    c.globalAlpha = was * 0.35; disc(evo ? '#FF7A45' : '#5FD3A8', a, b, 0.85 * s); c.globalAlpha = was * 0.9; disc('#fff', a, b, 0.66 * s); c.globalAlpha = was; c.save(); c.translate(a, b); c.scale(s, s);
    if (!evo) line('#48534E', 0.06, [-0.3, 0.2], [0.3, 0.27], [-0.3, 0.34], [0.3, 0.41]);
    c.fillStyle = evo ? '#15201C' : '#1F9D6B'; c.beginPath(); c.moveTo(-0.42, 0.1); c.lineTo(-0.4, -0.22); c.quadraticCurveTo(-0.25, -0.12, -0.12, -0.24); c.quadraticCurveTo(0.1, 0, 0.42, 0.02); c.quadraticCurveTo(0.5, 0.06, 0.46, 0.12); c.closePath(); c.fill();
    c.fillStyle = evo ? '#FF5A1F' : '#BFEBDD'; c.beginPath(); c.moveTo(-0.46, 0.08); c.lineTo(0.48, 0.1); c.quadraticCurveTo(0.5, 0.2, 0.36, 0.22); c.lineTo(-0.44, 0.22); c.closePath(); c.fill(); c.restore();
  }
  function mark({ z, o }) { // a high score to pass
    const p = spot(o.side * 4.6, 0, z); if (!p) return; const [a, b, s] = p, name = o.r.name.length > 14 ? o.r.name.slice(0, 13) + '…' : o.r.name; c.font = `700 ${0.62 * s}px ${FONT}`; c.textAlign = 'center';
    const W = Math.max(2.4 * s, c.measureText(name).width + 0.5 * s); line('#48534E', 0.14 * s, [a, b], [a, b - 2 * s]); c.fillStyle = '#fff'; c.fillRect(a - W / 2 - 0.08 * s, b - 3.58 * s, W + 0.16 * s, 1.76 * s); c.fillStyle = '#D9531E'; c.fillRect(a - W / 2, b - 3.5 * s, W, 1.6 * s);
    c.fillStyle = '#fff'; c.fillText(name, a, b - 2.82 * s); c.font = `700 ${0.5 * s}px ${FONT}`; c.fillText(o.r.points.toLocaleString('de-DE'), a, b - 2.16 * s);
  }
  function tree({ z, o }) {
    const p = spot(o.side * (6 + hash(o.k, 1) * 7), 0, z); if (!p) return; const [a, b, s] = p, top = b - (2.2 + hash(o.k, 2) * 1.8) * s;
    line('#7A5A41', 0.22 * s, [a, b], [a, top]); const q = o.k % 3 ? '#4E8455' : '#5F9660'; disc(q, a, top, 1.15 * s); disc(q, a + 0.5 * s, top + 0.5 * s, 0.8 * s);
  }
  function pine({ z, o }) {
    for (const n of [1, 2]) { const p = spot(o.side * (4.6 + n * 1.6 + hash(o.k, n) * 3), 0, z + (n - 1) * 3); if (!p) continue; const [a, b, s] = p, H = 4 + hash(o.k, n + 4) * 3; line('#5F4633', 0.24 * s, [a, b], [a, b - 0.8 * s]);
      for (let i = 0; i < 3; i++) { const y = b - (0.7 + i * H * 0.24) * s, r = (1.5 - i * 0.38) * s, t = H * 0.42 * s; c.fillStyle = i % 2 ? '#2F5E43' : '#28533B'; c.beginPath(); c.moveTo(a - r, y); c.lineTo(a, y - t); c.lineTo(a + r, y); c.fill(); if (o.T.snow) { c.fillStyle = '#fff'; c.beginPath(); c.moveTo(a - r * 0.45, y - t * 0.55); c.lineTo(a, y - t); c.lineTo(a + r * 0.45, y - t * 0.55); c.fill(); } } }
  }
  function house({ z, o }) {
    const n = o.T.night, H = 5 + hash(o.k, o.side + 2) * 9, x = o.side * 5.6, far = o.side * 11, tone = (n ? ['#2A2F55', '#33305E', '#262C4E'] : ['#C97B5A', '#D8B48A', '#B9665A'])[Math.floor(hash(o.k, 7 + o.side) * 3)];
    side(tone, x, 0, H, z, z + 6); wall(mix(tone, '#000000', 0.22), Math.min(x, far), Math.max(x, far), 0, H, z); if (z > 48) return;
    for (let y = 1.4; y < H - 1.2; y += 1.9) for (let i = 0; i < 3; i++) { const lit = hash(o.k * 9 + i, y) < 0.55; side(n ? (lit ? '#FFD56B' : '#1B2040') : lit ? '#FFF1CF' : '#6B5148', x - o.side * 0.02, y, y + 1.05, z + 0.6 + i * 1.8, z + 1.6 + i * 1.8); }
  }
  function tunnel({ z, o }) { // one side of the tube, with half of its ceiling
    const x = o.side * 5.4, H = up + 2.2, e = z + 7.02, tone = o.k % 2 ? '#4A4F57' : '#434850'; side(tone, x, 0, H, z, e); side('#F2B51D', x - o.side * 0.02, 1, 1.25, z, e); face(o.k % 2 ? '#33373E' : '#2D3137', [0, H, z], [0, H, e], [x, H, e], [x, H, z]);
    side('#FFE9A8', x - o.side * 0.03, 3.2, 3.6, z + 2.4, z + 4.6); face('#FFF3CB', [o.side * 0.5, H - 0.02, z + 1.5], [o.side * 0.5, H - 0.02, z + 5], [0, H - 0.02, z + 5], [0, H - 0.02, z + 1.5]);
  }
  function fan(color, a, b, r, n, droop, turn = 0) { c.fillStyle = color; for (let i = 0; i < n; i++) { const q = -Math.PI * (i + 0.5) / n + turn, x = a + Math.cos(q) * r, y = b + Math.sin(q) * r * 0.55 + droop * r; c.beginPath(); c.moveTo(a, b); c.quadraticCurveTo((a + x) / 2 - r * 0.05, b + Math.sin(q) * r * 0.95 - r * 0.18, x, y); c.quadraticCurveTo((a + x) / 2 + r * 0.05, b + Math.sin(q) * r * 0.5 + r * 0.08, a, b); c.fill(); } } // big leaves around one point
  function palm({ z, o }) {
    const p = spot(o.side * (5.6 + hash(o.k, 1) * 3.6), 0, z); if (!p) return; const [a, b, s] = p;
    if (o.k % 3 === 0) { const q = ['#E8674F', '#F2B51D', '#2A78D6'][Math.floor(hash(o.k, 6) * 3)]; line('#F7F1E3', 0.09 * s, [a, b], [a, b - 2.1 * s]); for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? '#fff' : q; c.beginPath(); c.moveTo(a, b - 2.6 * s); c.lineTo(a + (i - 3) * 0.5 * s, b - 1.8 * s); c.lineTo(a + (i - 2) * 0.5 * s, b - 1.8 * s); c.fill(); } line(q, 0.22 * s, [a - 1 * s, b - 0.12 * s], [a + 0.7 * s, b - 0.12 * s]); return; } // sunshade and towel
    const H = (3.8 + hash(o.k, 2) * 2) * s, l = o.side * -0.7 * s; c.strokeStyle = '#A07A4E'; c.lineWidth = 0.26 * s; c.beginPath(); c.moveTo(a, b); c.quadraticCurveTo(a, b - H * 0.6, a + l, b - H); c.stroke(); fan('#2F9455', a + l, b - H, 2 * s, 7, 0.28, 0.05 * Math.sin(g.t * 1.5 + o.k)); fan('#3FAE68', a + l, b - H, 1.6 * s, 5, 0.12, 0.05 * Math.sin(g.t * 1.5 + o.k)); disc('#7A5230', a + l - 0.15 * s, b - H + 0.12 * s, 0.15 * s); disc('#7A5230', a + l + 0.16 * s, b - H + 0.15 * s, 0.15 * s);
  }
  function jungle({ z, o }) {
    if (o.k % 5 === 0) { const x = o.side * 5.2, y = o.side * 7.4, H = 3.4 + hash(o.k, 1) * 2.4; side('#8C8468', x, 0, H, z, z + 2); wall('#A39A7B', Math.min(x, y), Math.max(x, y), 0, H, z); wall('#6E6750', Math.min(x, y) - 0.2, Math.max(x, y) + 0.2, H, H + 0.5, z - 0.05); wall('#4D7A3C', o.side * 6 - 0.35, o.side * 6 + 0.35, H - 1.6, H + 0.1, z - 0.08); } // ruin of a temple
    for (const n of [1, 2]) { const p = spot(o.side * (4.8 + n * 2 + hash(o.k, n) * 2), 0, z + n * 2.5); if (!p) continue; const [a, b, s] = p, H = (5 + hash(o.k, n + 3) * 4) * s; line('#5B452C', 0.4 * s, [a, b], [a, b - H]); fan('#1F6B36', a, b - H, 3 * s, 7, 0.3); fan('#2F8F49', a, b - H + 0.5 * s, 2.4 * s, 6, 0.35); line('#3E7F3A', 0.07 * s, [a + 1.3 * s, b - H + 0.6 * s], [a + (1.3 + 0.12 * Math.sin(g.t + o.k)) * s, b - H * 0.45]); }
    const q = spot(o.side * 4.4, 0, z); if (q) fan('#4DB35C', q[0], q[1], 1.25 * q[2], 7, 0);
  }
  function coral({ z, o }) {
    const q = ['#FF6F91', '#FFB84D', '#B56BFF', '#3ED9C4'][Math.floor(hash(o.k, o.side + 3) * 4)], p = spot(o.side * (4.8 + hash(o.k, 1) * 3), 0, z);
    if (p) { const [a, b, s] = p; for (let i = -2; i <= 2; i++) { const x = a + i * 0.42 * s, t = (1.2 + hash(o.k, i + 9) * 1.4) * s; line(q, 0.24 * s, [a + i * 0.12 * s, b], [x, b - t * 0.55], [x + i * 0.1 * s, b - t]); disc(q, x + i * 0.1 * s, b - t, 0.2 * s); } }
    const r = spot(o.side * (8.6 + hash(o.k, 2) * 3), 0, z + 3); if (r) for (let i = 0; i < 4; i++) { const [a, b, s] = r; line(i % 2 ? '#1E8A5F' : '#27A671', 0.22 * s, ...[0, 1, 2, 3, 4, 5].map(j => [a + (i - 1.5) * 0.5 * s + Math.sin(g.t * 2 + j * 0.9 + i + o.k) * 0.09 * j * s, b - j * (0.6 + 0.2 * hash(o.k, i)) * s])); }
    const f = spot(o.side * (5.5 + 3 * hash(o.k, 5)) + Math.sin(g.t * 0.8 + o.k) * 2, 2.6 + hash(o.k, 7) * 3.4, z + 1); if (f) { const [a, b, s] = f, d = Math.cos(g.t * 0.8 + o.k) < 0 ? -1 : 1, l = ['#FF8A3D', '#FFE156', '#7FE0FF'][o.k % 3 < 0 ? 0 : o.k % 3]; c.fillStyle = l; c.beginPath(); c.moveTo(a - d * 0.4 * s, b); c.lineTo(a - d * 0.95 * s, b - 0.34 * s); c.lineTo(a - d * 0.95 * s, b + 0.34 * s); c.fill(); disc(l, a, b, 0.58 * s, 0.33 * s); line('#fff', 0.09 * s, [a, b - 0.24 * s], [a, b + 0.24 * s]); disc('#15201C', a + d * 0.34 * s, b - 0.07 * s, 0.06 * s); }
  }
  function rock({ z, o }) {
    const big = o.k % 4 === 0, p = spot(o.side * (big ? 13 : 5.4 + hash(o.k, 1) * 5), (big ? 6 : 0.4 + hash(o.k, 2) * 6) + 0.3 * Math.sin(g.t + o.k), z); if (!p) return; const [a, b, s] = p, r = (big ? 2.6 : 0.5 + hash(o.k, 3) * 0.6) * s;
    const q = big ? ['#E98A5B', '#5BC0E9', '#C77BE0'][Math.floor(hash(o.k, 4) * 3)] : '#77718F'; disc(q, a, b, r); c.save(); c.beginPath(); c.arc(a, b, Math.max(0, r), 0, 7); c.clip(); disc('rgba(0,0,0,.22)', a + r * 0.45, b + r * 0.35, r); c.restore();
    if (big) { c.save(); c.translate(a, b); c.rotate(-0.35); c.strokeStyle = '#F4D9A8'; c.lineWidth = 0.2 * s; c.beginPath(); c.ellipse(0, 0, r * 1.7, r * 0.42, 0, -0.35, Math.PI + 0.35); c.stroke(); c.restore(); } else { disc('#5A5572', a - r * 0.3, b - r * 0.2, r * 0.24); disc('#5A5572', a + r * 0.25, b + r * 0.3, r * 0.16); }
  }
  function sign({ z, o }) {
    const p = spot(4.3, 0, z); if (!p) return; const [a, b, s] = p; line('#48534E', 0.1 * s, [a, b], [a, b - 1.6 * s]); c.fillStyle = '#fff'; c.fillRect(a - 0.8 * s, b - 2.3 * s, 1.6 * s, 0.8 * s);
    c.fillStyle = '#15201C'; c.font = `700 ${0.5 * s}px ${FONT}`; c.textAlign = 'center'; c.fillText(`${o.k * 7 + 3} m`, a, b - 1.72 * s);
  }
  function runner() {
    const [a, b, s] = flat(cam(g.x * LANE, g.y, 0)), on = floor(g), [, base] = flat(cam(0, on, 0)), ph = g.t * (9 + g.speed / 3), air = g.y > on, low = g.slide > 0 && !air, skin = '#8A5A3C', ink = '#15201C', shirt = '#FFF7F0', evo = g.t < g.evo, spring = g.t < g.spring, boot = evo ? '#FF5A1F' : spring ? '#1F9D6B' : '#2A78D6';
    disc(`rgba(21,32,28,${air ? 0.18 : 0.3})`, a, base, 0.42 * s, 0.13 * s);
    if (evo) for (const q of [-0.22, 0, 0.22]) { c.globalAlpha = 0.45; line(q ? '#FF7A45' : '#FFD452', 0.12 * s, [a + q * s, b - 0.1 * s], [a + q * 1.8 * s, b + (0.7 + 0.25 * Math.sin(g.t * 40 + q * 9)) * s]); } c.globalAlpha = 1;
    if (safe(g) && !evo && Math.sin(g.t * 30) > 0) c.globalAlpha = 0.45; // blinks: the end is near
    c.save(); c.translate(a, b); c.scale(s * (low ? 1.2 : 1), s * (low ? 0.5 : 1)); c.rotate((g.lane - g.x) * 0.22 - phi * 0.18 + (g.t < g.stumble ? Math.sin(g.t * 13) * 0.3 * (g.stumble - g.t) / STUMBLE : 0));
    [0, Math.PI].forEach((d, i) => { const e = i ? 1 : -1, lift = air ? 0.35 + 0.1 * i : low ? 0.1 : Math.max(0, Math.sin(ph + d)) * 0.5, up = spring ? 0.16 : 0;
      line(skin, 0.15, [e * 0.1, -0.85 - up], [e * 0.15, -0.46 - lift * 0.25 - up], [e * 0.12, -0.06 - lift - up]); if (spring) line('#DDE3E0', 0.045, [e * 0.04, -0.02 - lift - up], [e * 0.22, 0.03 - lift - up], [e * 0.04, 0.08 - lift - up], [e * 0.22, 0.13 - lift - up]); line(boot, 0.17, [e * 0.11, -0.05 - lift - up], [e * 0.15, -0.05 - lift - up]);
      const arm = air ? 0.45 : Math.sin(ph + d) * 0.16; line(skin, 0.11, [e * 0.23, -1.4 - up], [e * 0.36, -1.14 - arm / 2 - up], [e * 0.27, -1.02 - arm - up]); });
    if (spring) c.translate(0, -0.16);
    line(ink, 0.34, [0, -0.88], [0, -0.92]); line(shirt, 0.4, [0, -1.06], [0, -1.34]);
    [-0.1, 0, 0.1].forEach(x => line('#D9531E', 0.05, [x, -1.32], [x, -1.12])); // the bars of the logo
    disc(skin, 0, -1.7, 0.16); c.fillStyle = ink; c.beginPath(); c.arc(0, -1.73, 0.17, Math.PI * 0.95, Math.PI * 2.05); c.fill();
    if (B.helmet) { disc('rgba(214,246,255,.3)', 0, -1.7, 0.31); c.strokeStyle = '#EAF7FB'; c.lineWidth = 0.05; c.beginPath(); c.arc(0, -1.7, 0.31, 0, 7); c.stroke(); line('#C9D2D6', 0.3, [0, -1.12], [0, -1.3]); }
    c.restore(); c.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- window
const KEYS = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'up', w: 'up', ' ': 'up', ArrowDown: 'down', s: 'down' }, BEST = 'lw-spiel';
/** onEnd = gets the points of every finished game and may give html below them, such as a ranking; rivals = whose high scores get a sign */
function open(done, onEnd, rivals = () => []) {
  const el = document.createElement('div'), $ = s => el.querySelector(s); el.className = 'spiel'; el.tabIndex = -1; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Laufspiel');
  el.innerHTML = '<canvas aria-hidden="true"></canvas><div class="sp-top"><b data-p>0</b><span><i></i><span data-c>0</span></span><button class="btn ghost" data-x aria-label="Schließen">✕</button></div><div class="sp-tip">Wischen oder Pfeiltasten: ausweichen, springen, rutschen, abbiegen</div><div class="sp-pow"></div><div class="sp-box" hidden></div>';
  document.body.append(el); el.focus();
  const cv = $('canvas'), c = cv.getContext('2d'), box = $('.sp-box'); let g, last = 0, frame = 0, wait = false, from = null;
  const best = () => Number(localStorage.getItem(BEST)) || 0;
  const size = () => { const r = Math.min(2, devicePixelRatio || 1); cv.width = innerWidth * r; cv.height = innerHeight * r; c.setTransform(r, 0, 0, r, 0, 0); paint(c, innerWidth, innerHeight, g); };
  const begin = () => { g = root.LaufSpiel.now = make(); wait = false; last = 0; box.hidden = true; el.focus(); size(); cancelAnimationFrame(frame); frame = requestAnimationFrame(tick); };
  function ask(html) { box.innerHTML = html; box.hidden = false; setTimeout(() => { const b = box.querySelector('button'); if (b) b.focus(); }, 600); } // later, so that a last key press does not hit it
  function tick(t) {
    if (wait) return;
    g.rivals = rivals(); const trip = g.stumble; step(g, last ? Math.min(0.05, (t - last) / 1000) : 0); last = t; if (g.stumble > trip && navigator.vibrate) navigator.vibrate(60); paint(c, innerWidth, innerHeight, g);
    $('[data-p]').textContent = points(g).toLocaleString('de-DE'); $('[data-c]').textContent = g.coins; $('.sp-tip').hidden = g.t > 5; $('.sp-pow').innerHTML = [['spring', 'Sprungfederschuhe'], ['evo', 'Adidas Evo Pro 4'], ['stumble', 'Gestolpert']].filter(([k]) => g.t < g[k]).map(([k, name]) => `<div class="${k}"><b>${name}</b><i style="width:${(g[k] - g.t) / (POWER[k] || STUMBLE) * 100}%"></i></div>`).join('');
    if (!g.over) { frame = requestAnimationFrame(tick); return; }
    if (navigator.vibrate) navigator.vibrate(120);
    const n = points(g), was = best(); if (n > was) localStorage.setItem(BEST, n);
    ask(`<div role="status"><h2>${n > was ? 'Neuer Rekord' : 'Vorbei'}</h2><p><b class="mono">${n.toLocaleString('de-DE')}</b> Punkte</p><p class="small muted">${Math.floor(g.dist).toLocaleString('de-DE')} m, ${g.coins} Münzen${n > was ? '' : `. Rekord: ${was.toLocaleString('de-DE')}`}</p></div><div class="row"><button class="btn primary" data-again>Nochmal</button><button class="btn ghost" data-x>Schließen</button></div>${onEnd ? '<div class="sp-rank"></div>' : ''}`);
    if (onEnd) { const r = $('.sp-rank'); onEnd(n).then(html => { r.innerHTML = html; }); }
  }
  function pause() { if (document.hidden && !g.over && !wait) { wait = true; cancelAnimationFrame(frame); ask('<h2>Pause</h2><div class="row"><button class="btn primary" data-on>Weiter</button><button class="btn ghost" data-x>Schließen</button></div>'); } }
  function key(e) {
    e.stopPropagation();
    if (e.key === 'Escape') return close();
    if (/^Tab$/.test(e.key)) { const l = [...el.querySelectorAll('button')].filter(b => b.offsetParent), i = l.indexOf(document.activeElement); e.preventDefault(); l[(i + (e.shiftKey ? l.length - 1 : 1)) % l.length].focus(); return; }
    const k = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key]; if (k && box.hidden) { e.preventDefault(); if (!e.repeat) act(g, k); }
  }
  function close() { cancelAnimationFrame(frame); document.removeEventListener('keydown', key, true); document.removeEventListener('visibilitychange', pause); removeEventListener('resize', size); el.remove(); done(); }
  el.onclick = e => { const b = e.target.closest('button'); if (!b) return; if ('x' in b.dataset) close(); else if ('again' in b.dataset) begin(); else { wait = false; last = 0; box.hidden = true; el.focus(); frame = requestAnimationFrame(tick); } };
  el.onpointerdown = e => { from = [e.clientX, e.clientY]; };
  el.onpointermove = e => { if (!from) return; const x = e.clientX - from[0], y = e.clientY - from[1]; if (Math.max(Math.abs(x), Math.abs(y)) < 26) return; from = null; act(g, Math.abs(x) > Math.abs(y) ? x < 0 ? 'left' : 'right' : y < 0 ? 'up' : 'down'); };
  el.onpointerup = el.onpointercancel = () => { from = null; };
  document.addEventListener('keydown', key, true); document.addEventListener('visibilitychange', pause); addEventListener('resize', size); begin();
}
const api = { make, act, step, points, open };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.LaufSpiel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
