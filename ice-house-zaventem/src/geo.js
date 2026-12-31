// Plattegrond van de luchthaven, in meter.
// Banen: echte drempelcoördinaten uit de eAIP van skeyes (EBBR AD 2, geraadpleegd 30/12/2026).
// Pieren, standplaatsen, taxiwegen, platformen en ICE HOUSE: schematisch.
const LAT0 = 50.9005, LON0 = 4.4845, MLAT = 111250, MLON = 70200;
const en = (lat, lon) => [(lon - LON0) * MLON, (lat - LAT0) * MLAT];
const A = en(50.900150, 4.459944), B = en(50.912667, 4.503264);
const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
const U = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];            // u = langs baan 07L/25R
const uv = ([e, n]) => [e * U[0] + n * U[1], -e * U[1] + n * U[0]];
export const NORTH = uv([0, 1]);

export const RUNWAYS = [
  { id: '07L/25R', a: uv(en(50.899072, 4.456217)), b: uv(en(50.912667, 4.503264)), w: 45, na: '07L', nb: '25R' },
  { id: '07R/25L', a: uv(en(50.889039, 4.480425)), b: uv(en(50.898942, 4.523300)), w: 45, na: '07R', nb: '25L' },
  { id: '01/19', a: uv(en(50.886928, 4.491414)), b: uv(en(50.912928, 4.502019)), w: 50, na: '01', nb: '19' },
];

// startconfiguraties: hold = wachtpunt, start = begin startrol, dir = richting, platform = dichtstbij (aanname)
const dirOf = (p, q) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / d, (q[1] - p[1]) / d]; };
const along = (p, d, s) => [p[0] + d[0] * s, p[1] + d[1] * s];
const cfg = (r, fromB, off, hold, platform) => {
  const p = fromB ? r.b : r.a, q = fromB ? r.a : r.b, dir = dirOf(p, q);
  return { dir, start: along(p, dir, off), hold, platform };
};
export const CONFIGS = {
  '25R': cfg(RUNWAYS[0], true, 120, [1560, 480], 'M'),
  '07L': cfg(RUNWAYS[0], false, 120, [-1800, 480], 'W'),
  '07R': cfg(RUNWAYS[1], false, 120, [-790, -900], 'S'),
};
// Remote platformen: plaatsen naast elkaar, toestellen rijden erdoor (in → plaats → uit), nooit achteruit.
export const PAD = 110;                                       // afstand tussen twee plaatsen
const plat = (name, u0, step, vin, v, vout) => {
  const pads = [0, 1, 2, 3].map((k) => ({ at: [u0 + step * k, v], in: [u0 + step * k, vin], out: [u0 + step * k, vout] }));
  return { name, pads, at: pads[0].at, step, dir: [0, Math.sign(vout - vin)] };
};
export const PLATFORMS = {
  W: plat('Whiskey', -970, -PAD, 200, 340, 480),
  M: plat('Mike', 760, PAD, 200, 340, 480),
  S: plat('South', -1180, -PAD, -720, -810, -900),
};
export const ICEHOUSE = [520, -170];
export const DESKS = { SP: [-775, -822], AP: [-695, -822] };
// Pieren met onderdoorgangen voor de dienstweg (schematisch)
export const ROAD_FRONT = -629.5;
export const PIERS = [
  { id: 'Pier B', u: -560, v0: -640, v1: -40, w: 40, gaps: [ROAD_FRONT, -280] },
  { id: 'Pier A', u: -60, v0: -640, v1: 150, w: 40, gaps: [ROAD_FRONT, -275] },
];
export const TERMINAL = { u0: -700, u1: 80, v0: -780, v1: -640 };

// ---- standplaatsen: pos, richting neus, laan-punt. road = afstand neuszijde tot dienstweg
export const HEAD = { N: 32, W: 46 };                        // van toestel tot dienstweg
export const ORBIT = { N: [30, 28.4], W: [44.5, 42.7] };       // ellips waarop een truck rond het toestel rijdt
const A0 = 1;                                                  // hoek waar een truck wacht (schuin voor de vleugel)
export const STANDS = [];
const stand = (id, u, v, nose, lane, size, area, head = HEAD[size]) => STANDS.push({ i: STANDS.length, id, pos: [u, v], nose, lane, size, area, head });
for (let k = 0; k < 5; k++) {
  stand('B' + (30 + 2 * k), -632, -575 + k * 118, [1, 0], [-860, -575 + k * 118], 'W', 'Pier B');
  stand('B' + (31 + 2 * k), -488, -575 + k * 118, [-1, 0], [-310, -575 + k * 118], 'W', 'Pier B');
}
for (let k = 0; k < 11; k++) {
  stand('A' + (40 + 2 * k), -118, -590 + k * 70, [1, 0], [-310, -590 + k * 70], 'N', 'Pier A');
  stand('A' + (41 + 2 * k), -2, -590 + k * 70, [-1, 0], [160, -590 + k * 70], 'N', 'Pier A');
}
for (let k = 0; k < 8; k++) stand('E' + (1 + k), 292, -590 + k * 72, [1, 0], [160, -590 + k * 72], 'N', 'Apron oost');
for (let k = 0; k < 10; k++) stand('C' + (1 + k), -970 - k * 70, 117, [0, -1], [-970 - k * 70, 200], 'N', 'Apron west');
for (let k = 0; k < 9; k++) {
  stand('P' + (1 + k), -1000 - k * 96, -579.5, [0, -1], [-1000 - k * 96, -487], 'W', 'Parking west', 50);
  stand('P' + (10 + k), -1000 - k * 96, -395, [0, 1], [-1000 - k * 96, -487], 'W', 'Parking west', 50);
}
for (let k = 0; k < 12; k++) {
  stand('Q' + (1 + k), -990 - k * 70, -310, [0, -1], [-990 - k * 70, -227], 'N', 'Parking west', 35);
  stand('Q' + (13 + k), -990 - k * 70, -144, [0, 1], [-990 - k * 70, -227], 'N', 'Parking west');
}
/** Punt in het assenstelsel van een toestel (x = neus, y = links) naar de kaart. */
export const place = (pos, dir, x, y) => [pos[0] + dir[0] * x - dir[1] * y, pos[1] + dir[1] * x + dir[0] * y];
for (const s of STANDS) {
  const o = ORBIT[s.size], h = s.head, y0 = s.size === 'W' ? 23 : 15, S = {};
  for (const [k, sd] of [['L', 1], ['R', -1]]) S[k] = { at: place(s.pos, s.nose, o[0] * Math.cos(A0), sd * o[1] * Math.sin(A0)), road: place(s.pos, s.nose, h, sd * y0) };
  s.spot = S;
}

// ---- netwerken: één voor toestellen, één apart voor trucks (dienstwegen)
function net() {
  const nodes = [], idx = new Map(), adj = [], trees = new Map();
  const key = (p) => Math.round(p[0] * 2) + ',' + Math.round(p[1] * 2);
  const node = (p) => { const k = key(p); if (!idx.has(k)) { idx.set(k, nodes.length); nodes.push([p[0], p[1]]); adj.push([]); } return idx.get(k); };
  const link = (p, q, leaf) => { const a = node(p), b = node(q); if (a === b) return; const d = Math.hypot(p[0] - q[0], p[1] - q[1]); adj[a].push([b, d, leaf]); adj[b].push([a, d, leaf]); };
  // Kortste-padboom naar de bestemming: alle routes naar hetzelfde punt lopen in dezelfde richting, dus geen tegenliggers.
  const tree = (b) => {
    if (trees.has(b)) return trees.get(b);
    const n = nodes.length, dist = new Array(n).fill(Infinity), next = new Array(n).fill(-1), done = new Array(n).fill(false); dist[b] = 0;
    for (;;) {
      let m = -1; for (let i = 0; i < n; i++) if (!done[i] && dist[i] < Infinity && (m < 0 || dist[i] < dist[m])) m = i;
      if (m < 0) break; done[m] = true;
      if (m !== b && adj[m].some((e) => e[2] === m)) continue;       // platformplaats of standplaats: geen doorgang
      for (const [k, d] of adj[m]) if (dist[m] + d < dist[k] - 1e-6) { dist[k] = dist[m] + d; next[k] = m; }
    }
    const r = { dist, next }; trees.set(b, r); return r;
  };
  const route = (p, q) => { const a = node(p), b = node(q), t = tree(b); if (t.dist[a] === Infinity) throw new Error('geen route ' + p + ' → ' + q); const pts = []; for (let i = a; i >= 0; i = t.next[i]) pts.push(nodes[i]); return { pts, len: t.dist[a] }; };
  return { node, link, route, line(fixed, axis, from, to, extra) {
    const s = [...new Set([from, to, ...extra])].filter((x) => x >= Math.min(from, to) && x <= Math.max(from, to)).sort((a, b) => a - b), P = (x) => axis === 'v' ? [fixed, x] : [x, fixed];
    for (let i = 1; i < s.length; i++) link(P(s[i - 1]), P(s[i])); return [P(from), P(to)];
  }, leaf(p, q) { link(p, q, node(p)); } };
}
const taxi = net(), road = net();
export const LANES = [], ROADS = [];
const vs = (u) => STANDS.filter((s) => s.lane[0] === u && s.nose[1] === 0).map((s) => s.lane[1]);
const us = (v) => STANDS.filter((s) => s.lane[1] === v && s.nose[0] === 0).map((s) => s.lane[0]);
const pu = (k) => PLATFORMS[k].pads.map((q) => q.at[0]);
const lane = (...a) => LANES.push(taxi.line(...a));
lane(-860, 'v', -720, 480, [...vs(-860), 200, -227, -487]);
lane(-310, 'v', -590, 480, [...vs(-310), 200]);
lane(160, 'v', -590, 480, [...vs(160), 200]);
lane(200, 'h', -1600, 1090, [...us(200), ...pu('W'), ...pu('M'), -1440, -860, -310, 160]);
lane(480, 'h', -1800, 1560, [...pu('W'), ...pu('M'), -1440, -860, -310, 160]);
lane(-1440, 'v', 200, 480, []);
lane(-227, 'h', -1760, -860, us(-227));
lane(-487, 'h', -1768, -860, us(-487));
lane(-720, 'h', -1620, -860, pu('S'));
lane(-1620, 'v', -900, -720, []);
lane(-900, 'h', -1620, -790, pu('S'));
for (const s of STANDS) taxi.leaf(s.pos, s.lane);
for (const p of Object.values(PLATFORMS)) for (const q of p.pads) { taxi.leaf(q.at, q.in); taxi.leaf(q.at, q.out); }
/** Kortste taxiroute. Naar een platformplaats altijd via de ingang, ervan weg via de uitgang. */
const cache = new Map(), padOf = (p) => { for (const f of Object.values(PLATFORMS)) for (const q of f.pads) if (q.at === p || (q.at[0] === p[0] && q.at[1] === p[1])) return q; return null; };
export function route(p, q) {
  const k = p + '>' + q; if (cache.has(k)) return cache.get(k);
  const a = padOf(p), b = padOf(q), m = taxi.route(a ? a.out : p, b ? b.in : q), d = (x, y) => Math.hypot(x[0] - y[0], x[1] - y[1]);
  const r = { pts: [...(a ? [p] : []), ...m.pts, ...(b ? [q] : [])], len: m.len + (a ? d(p, a.out) : 0) + (b ? d(q, b.in) : 0) }; cache.set(k, r); return r;
}

// ---- dienstwegen en depot
export const DEPOT_U = -760;
export const DEPOT = { SP: [], AP: [] };
for (const [h, n, v0] of [['SP', 10, -652], ['AP', 5, -743]]) for (let j = 0; j < n; j++) for (const sd of [-1, 1]) DEPOT[h].push({ at: [DEPOT_U + sd * 26, v0 - 9 * j], road: [DEPOT_U, v0 - 9 * j], depot: true });
const rd = (fixed, axis, from, to, extra) => ROADS.push(road.line(fixed, axis, from, to, extra));
const spots = (f, ax) => STANDS.filter(f).flatMap((s) => [s.spot.L.road[ax], s.spot.R.road[ax]]);
const at = (ax, x) => STANDS.filter((s) => Math.abs(s.spot.L.road[ax] - x) < .01 && Math.abs(s.spot.R.road[ax] - x) < .01);
const col = (u, extra) => { const y = at(0, u).flatMap((s) => [s.spot.L.road[1], s.spot.R.road[1]]); rd(u, 'v', ROAD_FRONT, Math.max(...y), [...y, ...extra]); };
const rowR = (v, extra) => { const x = at(1, v).flatMap((s) => [s.spot.L.road[0], s.spot.R.road[0]]); rd(v, 'h', Math.min(...x), Math.max(-925, ...extra), [...x, -925, ...extra]); };
const cu = [-586, -534, -86, -34, 324];
rowR(ROAD_FRONT, [DEPOT_U, ...cu]);
col(-586, [-280]); col(-534, [-280]); col(-86, [-275]); col(-34, [-275]); col(324, []);
rd(-280, 'h', -586, -534, []); rd(-275, 'h', -86, -34, []);
rd(-925, 'v', ROAD_FRONT, 85, [-345, -112]);
rowR(-345, []); rowR(-112, []); rowR(85, []);
rd(DEPOT_U, 'v', ROAD_FRONT, -779, [...DEPOT.SP, ...DEPOT.AP].map((d) => d.road[1]));
for (const s of STANDS) for (const k of ['L', 'R']) road.leaf(s.spot[k].at, s.spot[k].road);
for (const d of [...DEPOT.SP, ...DEPOT.AP]) road.leaf(d.at, d.road);
/** Kortste weg voor een truck, enkel over dienstwegen. */
export const drive = (p, q) => road.route(p, q);
