// Verkeersregeling: niemand raakt elkaar. Kijkt naar dezelfde posities als het 3D-beeld.
import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULTS, T_MAX, compare } from '../src/engine.js';
import { audit, clearance, flightPose, onTrack, H } from '../src/motion.js';
import { STANDS } from '../src/geo.js'; import { randomCase } from '../scripts/botsingen.mjs';
const P = (o = {}) => ({ ...structuredClone(DEFAULTS), ...o });
const vrij = (p, dt = 0.04) => { const c = compare(p); for (const m of ['nu', 'ice']) { const a = audit(c[m], dt); assert.equal(a.n, 0, m + ' ' + JSON.stringify(a.hits.slice(0, 3)) + JSON.stringify(p)); } };

test('de detector werkt: ziet een botsing, een bijna-botsing en vrije ruimte', () => {
  const q = (x, y, h = 0) => ({ p: [x, y], h });
  assert.ok(clearance('N', q(0, 0), 'N', q(30, 0)) < 0); assert.ok(clearance('W', q(0, 0), 'T', q(0, 30)) < 0);
  assert.ok(clearance('N', q(0, 0), 'T', q(16, 24)) > 0); assert.ok(clearance('N', q(0, 0), 'N', q(0, 70)) > 20);
});
test('de ochtend waarin een medecursist botsingen zag (beginwaarden, 08:34, 10:43 en 12:30)', () => vrij(P(), 0.02));
for (const [naam, o] of Object.entries({ 'zwaar ijs': { iceCon: 3 }, 'laag zicht': { skeyes: 'zicht' }, 'baan een half uur dicht': { skeyes: 'sneeuw', iceCon: 3 }, 'baan 07L': { runway: '07L', bays: 4 }, 'baan 07R': { runway: '07R', bays: 4 },
  'platform aan de verkeerde kant': { runway: '25R', platform: 'S', bays: 4 }, 'trucks delen': { share: true, bays: 3 }, 'drukste ochtend, meeste trucks': { perHour: 45, iceCon: 3, trucks: { SPc: 10, SPo: 10, APo: 10 }, bays: 4, share: true }, 'enkel wide-bodies': { mix: { R: 0, N: 0, W: 100 }, perHour: 20 } }))
  test('geen botsingen: ' + naam, () => vrij(P(o)));
test('geen botsingen: 12 ochtenden met willekeurige instellingen', () => { for (let i = 501; i <= 512; i++) vrij(randomCase(i)); });
test('nooit twee toestellen op één standplaats', () => { for (const o of [{}, { iceCon: 3, perHour: 45 }]) for (const m of ['nu', 'ice']) { const l = STANDS.map(() => []); for (const f of compare(P(o))[m].flights) for (const s of f.segs) if (s.stand !== undefined) l[s.stand].push([s.t0, s.t1, f.id]);
  for (const x of l) { x.sort((a, b) => a[0] - b[0]); for (let i = 1; i < x.length; i++) if (x[i][2] !== x[i - 1][2]) assert.ok(x[i][0] >= x[i - 1][1], JSON.stringify([x[i - 1], x[i]])); } } });
test('geen sprongen: toestellen en trucks bewegen vloeiend', () => { const r = compare(P({ skeyes: 'zicht' })).nu;
  for (const f of r.flights) for (let i = 1; i < f.segs.length; i++) { const t = f.segs[i].t0, a = flightPose(r, f, t - 1e-4), b = flightPose(r, f, t + 1e-4); if (a && b) assert.ok(Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) < 2, f.id + ' ' + f.segs[i].kind + ' ' + t); }
  for (const x of [...r.flights, ...r.trucks]) for (const s of x.segs) if (s.track && s.kind !== 'start') for (let t = s.t0; t < s.t1 - H; t += H) { const a = onTrack(s.track, t), b = onTrack(s.track, t + H); assert.ok(Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) < 45, x.id); } });
test('extreme ochtenden met genoeg trucks lopen niet vast', () => { for (const i of [5, 11, 23, 30, 66, 70, 74]) { const c = compare(randomCase(i)); for (const m of ['nu', 'ice']) assert.equal(c[m].kpi.unfinished, 0, i + m); } assert.ok(T_MAX > 0); });
