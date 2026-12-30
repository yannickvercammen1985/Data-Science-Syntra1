import test from 'node:test'; import assert from 'node:assert/strict';
import { DEFAULTS, TYPES, ICECON, makeFlights, runDay, compare, manyDays } from '../src/engine.js';
import { STANDS, PLATFORMS, CONFIGS, RUNWAYS, route } from '../src/geo.js';
const P = (o = {}) => ({ ...structuredClone(DEFAULTS), ...o });
const CASES = [{}, { iceCon: 3 }, { skeyes: 'zicht' }, { skeyes: 'sneeuw' }, { platform: 'dicht' }, { bays: 3, share: true }, { runway: '07L', iceCon: 3 }, { runway: '07R' }, { onTime: 0, accuracy: 20 }];

test('banen: lengte uit coördinaten klopt met de eAIP (3638, 3211, 2987 m)', () => {
  const len = RUNWAYS.map((r) => Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]));
  [3638, 3211, 2987].forEach((x, i) => assert.ok(Math.abs(len[i] - x) < 25, `${len[i]} vs ${x}`));
});
test('elke standplaats is bereikbaar vanaf platformen en wachtpunten', () => {
  for (const s of STANDS) for (const q of [...Object.values(PLATFORMS).map((x) => x.at), ...Object.values(CONFIGS).map((x) => x.hold)]) assert.ok(route(s.pos, q).len > 0);
});
test('zelfde seed geeft exact hetzelfde resultaat', () => assert.deepEqual(compare(P()).ice.kpi, compare(P()).ice.kpi));
test('beide werkwijzen krijgen dezelfde vluchten', () => { const c = compare(P()); assert.deepEqual(c.nu.flights.map((f) => [f.std, f.need, f.type]), c.ice.flights.map((f) => [f.std, f.need, f.type])); });
test('elke vlucht vertrekt of wordt geannuleerd', () => { for (const o of CASES) { const c = compare(P(o)); for (const m of ['nu', 'ice']) assert.equal(c[m].kpi.unfinished, 0, JSON.stringify(o) + m); } });
test('zonder ijs geen ontijzen, en beide werkwijzen zijn gelijk', () => { const c = compare(P({ iceCon: 0 })); assert.equal(c.nu.kpi.iced, 0); assert.equal(c.nu.kpi.avgDelay, c.ice.kpi.avgDelay); });
test('een truck doet nooit twee dingen tegelijk', () => { for (const o of CASES) for (const m of ['nu', 'ice']) for (const x of compare(P(o))[m].trucks) for (let i = 1; i < x.segs.length; i++) assert.ok(x.segs[i].t0 >= x.segs[i - 1].t1 - 1e-6, `${x.id} ${JSON.stringify(x.segs[i])}`); });
test('niemand vertrekt met ijs of met een verlopen holdover', () => { for (const o of CASES) for (const m of ['nu', 'ice']) { const p = P(o); for (const f of compare(p)[m].flights) if (f.need && f.state === 'weg') { assert.ok(f.spray > 0); assert.ok(f.off - f.iceEnd <= ICECON[p.iceCon].hot + 1e-6); } } });
test('contracten: zonder delen rijdt een truck enkel voor eigen klanten', () => { const r = compare(P()).ice; for (const x of r.trucks) for (const s of x.segs) if (s.kind === 'spuiten') assert.equal(r.flights[s.f].handler, x.h); });
test('open bakjes komen nooit op het platform', () => { for (const x of compare(P({ bays: 4 })).nu.trucks) if (!x.closed) assert.ok(!x.segs.some((s) => s.platform)); });
test('wide-body krijgt twee trucks, andere één', () => { const r = compare(P()).ice; for (const f of r.flights) if (f.spray === 1) assert.equal(r.trucks.filter((x) => x.segs.some((s) => s.f === f.i)).length, TYPES[f.type].trucks); });
test('startbaan: nooit sneller dan skeyes toelaat', () => { const p = P({ depCap: 20 }), o = compare(p).nu.flights.filter((f) => f.off).map((f) => f.off).sort((a, b) => a - b); for (let i = 1; i < o.length; i++) assert.ok(o[i] - o[i - 1] >= 3 - 1e-6); });
test('gesloten baan: geen starts tussen 08:00 en 08:30', () => { for (const f of compare(P({ skeyes: 'sneeuw' })).ice.flights) assert.ok(!(f.off >= 480 && f.off < 510)); });
test('truck buiten dienst werkt niet', () => assert.equal(compare(P({ off: ['SO1'] })).ice.trucks.find((x) => x.id === 'SO1').work, 0));
// Wat testen we hiermee NIET? Of de aannames (spuittijden, holdover, 2 min bellen) kloppen met Zaventem. Dat kan alleen met echte data.
test('eerlijkheid: bij een tekort aan baancapaciteit wint ICE HOUSE geen minuten, wel annuleringen', () => { const m = manyDays(P({ skeyes: 'zicht' }), 20); assert.ok(m.ice.cancelled < m.nu.cancelled); assert.ok(m.ice.redo < m.nu.redo); assert.ok(m.ice.avgDelay > m.nu.avgDelay - 5); });
