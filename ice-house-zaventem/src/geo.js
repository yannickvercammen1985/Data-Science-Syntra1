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
  '07L': cfg(RUNWAYS[0], false, 120, [-1640, 480], 'W'),
  '07R': cfg(RUNWAYS[1], false, 120, [-790, -900], 'S'),
};
export const PLATFORMS = {
  W: { name: 'Whiskey', at: [-1480, 620 - 270], lane: [-1480, 200] },
  M: { name: 'Mike', at: [760, 330], lane: [760, 480] },
  S: { name: 'South', at: [-1010, -900], lane: [-860, -900] },
};
export const ICEHOUSE = [520, -170];
export const DESKS = { SP: [-900, -470], AP: [-900, -640] };
export const DEPOT = { SP: [-860, -470], AP: [-860, -640] };
export const PIERS = [
  { id: 'Pier B', u: -560, v0: -640, v1: -40, w: 40 },
  { id: 'Pier A', u: -60, v0: -640, v1: 150, w: 40 },
];
export const TERMINAL = { u0: -700, u1: 80, v0: -780, v1: -640 };

// ---- standplaatsen: pos, richting neus, laan-punt
export const STANDS = [];
const stand = (id, u, v, nose, lane, size, area) => STANDS.push({ i: STANDS.length, id, pos: [u, v], nose, lane, size, area });
for (let k = 0; k < 5; k++) {
  stand('B' + (30 + 2 * k), -632, -575 + k * 118, [1, 0], [-860, -575 + k * 118], 'W', 'Pier B');
  stand('B' + (31 + 2 * k), -488, -575 + k * 118, [-1, 0], [-310, -575 + k * 118], 'W', 'Pier B');
}
for (let k = 0; k < 11; k++) {
  stand('A' + (40 + 2 * k), -118, -590 + k * 70, [1, 0], [-310, -590 + k * 70], 'N', 'Pier A');
  stand('A' + (41 + 2 * k), -2, -590 + k * 70, [-1, 0], [160, -590 + k * 70], 'N', 'Pier A');
}
for (let k = 0; k < 8; k++) stand('E' + (1 + k), 292, -590 + k * 72, [1, 0], [160, -590 + k * 72], 'N', 'Apron oost');
for (let k = 0; k < 6; k++) stand('C' + (1 + k), -1360 + k * 78, 105, [0, -1], [-1360 + k * 78, 200], 'N', 'Apron west');
for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++)
  stand('P' + (1 + r * 6 + k), -1560 + k * 100, r % 2 ? -170 - (r - 1) * 145 : -40 - r * 145 - 20, [0, r % 2 ? -1 : 1], [-1560 + k * 100, -120 - Math.floor(r / 2) * 290], 'W', 'Parking west');

// ---- wegennet: knopen en verbindingen, daarna kortste pad (Dijkstra)
const nodes = [], idx = new Map(), adj = [];
const key = (p) => Math.round(p[0]) + ',' + Math.round(p[1]);
const node = (p) => { const k = key(p); if (!idx.has(k)) { idx.set(k, nodes.length); nodes.push([Math.round(p[0]), Math.round(p[1])]); adj.push([]); } return idx.get(k); };
const link = (p, q) => { const a = node(p), b = node(q); if (a === b) return; const d = Math.hypot(nodes[a][0] - nodes[b][0], nodes[a][1] - nodes[b][1]); adj[a].push([b, d]); adj[b].push([a, d]); };
export const LANES = [];
const lane = (fixed, axis, from, to, extra) => {     // axis 'v': verticale laan op u=fixed
  const pts = [from, to, ...extra];
  const s = [...new Set(pts.map(Math.round))].filter((x) => x >= Math.min(from, to) && x <= Math.max(from, to)).sort((a, b) => a - b);
  const P = (x) => axis === 'v' ? [fixed, x] : [x, fixed];
  for (let i = 1; i < s.length; i++) link(P(s[i - 1]), P(s[i]));
  LANES.push([P(from), P(to)]);
};
const vs = (u) => STANDS.filter((s) => s.lane[0] === u && s.nose[1] === 0).map((s) => s.lane[1]);
const us = (v) => STANDS.filter((s) => s.lane[1] === v && s.nose[0] === 0).map((s) => s.lane[0]);
lane(-860, 'v', -900, 480, [...vs(-860), 200, -120, -410, -470, -640]);
lane(-310, 'v', -600, 480, [...vs(-310), 200]);
lane(160, 'v', -600, 480, [...vs(160), 200, -170]);
lane(200, 'h', -1640, 160, [...us(200), -860, -310, -1480]);
lane(480, 'h', -1640, 1560, [-860, -310, 160, 760]);
lane(-120, 'h', -1560, -860, us(-120));
lane(-410, 'h', -1560, -860, us(-410));
lane(-1640, 'v', 200, 480, []);
lane(-170, 'h', 160, 520, []);
lane(-900, 'h', -1010, -790, [-860]);
for (const s of STANDS) link(s.pos, s.lane);
for (const p of Object.values(PLATFORMS)) link(p.at, p.lane);

const cache = new Map();
/** Kortste route tussen twee punten uit het net: { pts, len } */
export function route(p, q) {
  const a = node(p), b = node(q), k = a + '-' + b;
  if (cache.has(k)) return cache.get(k);
  const dist = new Array(nodes.length).fill(Infinity), prev = new Array(nodes.length).fill(-1), done = new Set();
  dist[a] = 0;
  while (true) {
    let m = -1;
    for (let i = 0; i < nodes.length; i++) if (!done.has(i) && dist[i] < Infinity && (m < 0 || dist[i] < dist[m])) m = i;
    if (m < 0 || m === b) break;
    done.add(m);
    for (const [n, d] of adj[m]) if (dist[m] + d < dist[n]) { dist[n] = dist[m] + d; prev[n] = m; }
  }
  if (dist[b] === Infinity) throw new Error('geen route ' + k);
  const pts = []; for (let i = b; i >= 0; i = prev[i]) pts.unshift(nodes[i]);
  const r = { pts, len: dist[b] };
  cache.set(k, r); return r;
}
