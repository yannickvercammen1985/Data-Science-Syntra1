// Rekenmodel: één ochtend ontijzen, twee werkwijzen op exact dezelfde vluchten.
// Geen browsercode: draait in de app én in de tests (node --test).
import { STANDS, PLATFORMS, CONFIGS, DEPOT, ORBIT, route, drive } from './geo.js';
import { H, PUSH, TAXI, DRIVE, LINEUP, DIM, PS, tick, planePath, trackToPad, trackToRunway, truckPath, trackTruck, clash } from './motion.js';

export const T0 = 360, T_DEP_END = 720, T_MAX = 1200, DT = 0.5; // minuten na middernacht
export const TYPES = {
  R: { name: 'Regionaal', ex: 'bv. Embraer 190', pax: 95, trucks: 1, proc: [0, 16, 18, 22] },
  N: { name: 'Narrow-body', ex: 'bv. Airbus A320', pax: 150, trucks: 1, proc: [0, 19, 22, 27] },
  W: { name: 'Wide-body', ex: 'bv. Airbus A330', pax: 270, trucks: 2, proc: [0, 26, 30, 36] },
};
export const ICECON = [
  { name: 'Geen ijs', need: 0, hot: 999 },
  { name: 'Licht', need: 0.4, hot: 45 },
  { name: 'Matig', need: 0.75, hot: 30 },
  { name: 'Zwaar', need: 1, hot: 20 },
];
export const SKEYES = {
  normaal: { name: 'Normaal', f: 1 },
  zicht: { name: 'Laag zicht', f: 0.6 },
  sneeuw: { name: 'Baan sneeuwvrij maken (08:00-08:30)', f: 1, closed: [480, 510] },
  beperkt: { name: 'Capaciteit beperkt', f: 0.5 },
};
export const DEFAULTS = {
  seed: 7, iceCon: 2, perHour: 32, mix: { R: 20, N: 70, W: 10 }, apShare: 40,
  trucks: { SPc: 5, SPo: 5, APo: 4 }, off: [],
  platform: 'auto', bays: 1, runway: '25R', skeyes: 'normaal', depCap: 40,
  accuracy: 80, replan: 30, deadline: 45, onTime: 85, share: false, goal: 'delay', call: 2, margin: 0.85, fair: 45,
};
const SETUP = 3, PLAT_SETUP = 1.5, MAX_WAIT = 180, QUEUE = 5;   // QUEUE: zoveel toestellen mogen tegelijk aanschuiven bij de baan

const avg = (l) => l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0;
export function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/** Is dit toestel op tijdstip t ontijsd, met een holdover die nog loopt? */
export function iced(f, t) { let e = -1; for (const s of f.segs) if (s.kind === 'ontijzen' && s.t1 <= t) e = s.t1; return e >= 0 && !(f.exp || []).some((x) => x >= e && x <= t); }

/** De vluchten van de ochtend. Zelfde seed = zelfde ochtend, voor beide werkwijzen. */
export function makeFlights(p) {
  const r = rng(p.seed * 7919 + 13), out = [], shape = [1.25, 1.35, 1.1, 0.9, 0.75, 0.65];
  const tot = p.mix.R + p.mix.N + p.mix.W; if (!tot) return out;
  const ice = ICECON[p.iceCon];
  for (let h = 0; h < 6; h++) {
    const n = Math.round(p.perHour * shape[h]);
    for (let k = 0; k < n; k++) {
      const x = r() * tot, type = x < p.mix.R ? 'R' : x < p.mix.R + p.mix.N ? 'N' : 'W';
      const std = T0 + h * 60 + (k + r()) * 60 / n;
      const need = r() < ice.need, right = r() * 100 < p.accuracy;
      out.push({
        std, type, handler: r() * 100 < p.apShare ? 'AP' : 'SP', need, forecast: p.iceCon ? (right ? need : !need) : false,
        ready: std - Math.log(1 - r() * 0.95) * 4, loud: r(), late: -6 + r() * 14, complies: r() * 100 < p.onTime, g: r(), procF: 0.85 + r() * 0.3,
      });
    }
  }
  out.sort((a, b) => a.std - b.std);
  const cnt = { SP: 100, AP: 100 };
  out.forEach((f, i) => { f.i = i; f.id = (f.handler === 'AP' ? 'AV' : 'SW') + (cnt[f.handler]++); });
  return out;
}

export function buildTrucks(p) {
  const t = [];
  const add = (n, h, closed, tag) => { for (let k = 1; k <= n; k++) { const id = tag + k; t.push({ id, h, closed, off: p.off.includes(id) }); } };
  add(p.trucks.SPc, 'SP', true, 'SG'); add(p.trucks.SPo, 'SP', false, 'SO'); add(p.trucks.APo, 'AP', false, 'AO');
  return t;
}

/** Reken één ochtend door. mode: 'nu' (vandaag) of 'ice' (ICE HOUSE). */
export function runDay(p, mode, base) {
  const ice = mode === 'ice', cond = ICECON[p.iceCon], cfg = CONFIGS[p.runway], sk = SKEYES[p.skeyes];
  const sep = 60 / Math.max(4, p.depCap * sk.f);
  const platId = p.platform === 'auto' ? cfg.platform : p.platform, plat = platId === 'dicht' ? null : PLATFORMS[platId];
  const fl = base.map((f) => ({ ...f, segs: [], state: 'soon', known: false, listed: false, spray: 0 }));
  const nr = { SP: 0, AP: 0 };
  const trucks = buildTrucks(p).map((t) => { const home = { spot: DEPOT[t.h][nr[t.h]++], face: 'uit' }; return { ...t, home, at: home, free: !t.off, segs: [], since: T0 - 90, work: 0, drive: 0, station: false }; });
  const events = [], occupied = new Array(STANDS.length).fill(null), freeAt = new Array(STANDS.length).fill(-1), jobs = [], spraying = [], go = [], starts = [];
  let order = [], nextPlan = T0 - 30, plans = 0, tracks = [];
  // Trucks met gesloten cabine die vast op het platform staan: één tussen elke twee plaatsen, dus plaatsen + 1.
  const st = trucks.filter((t) => t.closed && !t.off).slice(0, plat ? p.bays + 1 : 0);
  st.forEach((t, i) => { t.station = true; t.at = { plat: platId, isl: i }; });
  const pads = plat ? plat.pads.slice(0, p.bays).map((q, i) => ({ ...q, i, f: null, tr: [st[i], st[i + 1]].filter(Boolean) })).filter((q) => q.tr.length) : [];

  const seg = (o, kind, t0, t1, extra) => { if (t1 > t0) o.segs.push({ kind, t0, t1, ...extra }); };
  const still = (x, t) => { seg(x, 'stil', x.since, t, { at: x.at }); x.since = t; };
  /** Truck vertrekt zodra zijn hele weg vrij is. Geeft de aankomsttijd. */
  const truckMove = (x, spot, now, face = 'in') => {
    if (x.at.spot === spot && x.at.face === face) return now;            // staat er al
    const P = truckPath(x.at.spot, x.at.face, spot); let tr, hit = null;
    for (let w = 0; ; w += 0.1) { tr = trackTruck(P, tick(now), w); if (!(hit = clash(tr, tracks, hit))) break; if (w > 90) throw new Error('truck raakt niet weg'); }
    tracks.push(tr); still(x, tr.go); seg(x, 'rijden', tr.go, tr.end, { track: tr }); x.drive += tr.end - tr.go; x.at = { spot, face }; x.since = tr.end; return tr.end;
  };
  const far = (x, f) => drive(x.at.spot.at, f.stand.spot.L.at).len;
  const assignGate = (f, t) => {
    const ok = (s) => occupied[s.i] === null && t >= freeAt[s.i] && (f.type !== 'W' || s.size === 'W');
    const a = STANDS.filter((s) => ok(s) && s.area.startsWith('Pier') && (f.type === 'W' || s.size === 'N')), n = a.length ? a : STANDS.filter((s) => ok(s) && (f.type === 'W' || s.size === 'N')), b = n.length ? n : STANDS.filter(ok);
    if (!b.length) return false; const s = b[Math.floor(f.g * b.length)]; occupied[s.i] = f; f.stand = s; f.from = s.pos; return true;
  };
  const leaveStand = (f, t, until) => { seg(f, 'gate', f.gateFrom, t, { stand: f.stand.i }); occupied[f.stand.i] = null; freeAt[f.stand.i] = until; };
  const procOf = (f) => TYPES[f.type].proc[p.iceCon] * f.procF;
  const travel = (f, from) => (from === f.stand.pos ? PUSH : 0) + route(from, cfg.hold).len / TAXI;
  const open = (T) => sk.closed && T >= sk.closed[0] && T < sk.closed[1] ? sk.closed[1] : T;
  /** Uiterste vertrektijd: einde holdover min taxitijd; zonder ijs telt het lange wachten. */
  const limit = (f) => f.need ? f.iceEnd + cond.hot - travel(f, f.from) : f.goT + p.fair;
  /** Geschatte starttijd als dit toestel om `arr` aan het wachtpunt kan zijn. */
  const slotFor = (arr) => { const ahead = go.filter((g) => limit(g) <= arr + cond.hot).length + spraying.filter((e) => e.arr <= arr).length, last = starts.length ? starts[starts.length - 1].T : -1e9; return open(Math.max(arr, last + (ahead + 1) * sep)); };
  // Alleen ICE HOUSE: pas spuiten als het toestel binnen de holdover-tijd kan vertrekken.
  const inTime = (f, now, from) => { if (!ice) return true; const end = now + procOf(f); return slotFor(end + travel(f, from)) - end <= cond.hot * p.margin; };
  const score = (f, now) => {
    if (!ice) return (f.redo ? 1e4 : 0) + (f.type === 'W' ? 1e3 : 0) + f.loud * 60 + Math.max(0, now - f.ready) * 0.5;
    if (f.redo) return 1e6;
    if (p.goal === 'schema') return -f.std;
    const w = p.goal === 'pax' ? TYPES[f.type].pax / 100 : 1;
    const wait = Math.max(0, now - f.ready);
    // Kort werk eerst, maar niemand blijft achteraan staan: na p.fair minuten wachten gaat een toestel voor (langste wachter eerst).
    if (wait > p.fair) return 100 + wait;
    return (20 + wait) * w / ((procOf(f) + 5) * TYPES[f.type].trucks) - Math.max(0, f.std - now) * 0.2;
  };
  const spray = (f, t, from) => { f.spray++; f.sprayStart = t; f.waitDeice ??= t - f.ready; const end = tick(t + procOf(f)) * H; spraying.push({ f, end, arr: end + travel(f, from) }); return end; };
  const clear = (f, t) => { f.iceEnd = t; f.state = 'klaar'; f.goT = t; const c = spraying.findIndex((e) => e.f === f); if (c >= 0) spraying.splice(c, 1); go.push(f); };
  /** Vroegste vrije starttijd vanaf `arr`, met `sep` minuten voor en na. */
  const freeSlot = (arr) => { let T = open(arr); for (const x of starts) { if (x.T <= T - sep + 1e-9) continue; if (x.T >= T + sep - 1e-9) break; T = open(x.T + sep); } return T; };

  /** Vertrek naar de baan: pas als het hele spoor vrij is, tot en met de start. */
  const depart = (f, t) => {
    const P = planePath(f.from, cfg.hold, p.runway), base = travel(f, f.from); let hit = null;
    for (let d = 0; d <= 12; d += 0.25) {
      const k0 = tick(t + d), T = tick(freeSlot(k0 * H + base) + H / 2) * H, pred = starts.filter((x) => x.T < T).pop();
      if (T - (k0 * H + base) > QUEUE * sep && !(sk.closed && T === sk.closed[1])) return 'vol';
      if (f.need && T - f.iceEnd > cond.hot) return 'verlopen';
      const tr = trackToRunway(P, f.type, k0, T, pred && T - pred.T < 30 ? pred.tr : null);
      if (!tr || (hit = clash(tr, tracks, hit))) continue;
      tracks.push(tr); starts.push({ T, tr }); starts.sort((a, b) => a.T - b.T);
      const t0 = k0 * H, arr = Math.min(T, t0 + base);
      if (f.pad) { seg(f, 'wacht platform', f.padFrom, t0, { pad: f.pad.i }); f.pad.f = null; f.pad.free = t0; } else leaveStand(f, t0, t0 + PUSH);
      seg(f, 'taxi', t0, arr, { track: tr }); seg(f, 'wacht baan', arr, T, { track: tr }); seg(f, 'start', T, tr.k1 * H, { track: tr });
      f.state = 'weg'; f.off = T; return 'ok';
    }
    return 'bezet';
  };

  for (let t = T0 - 60; t < T_MAX; t += DT) {
    tracks = tracks.filter((x) => (x.kc ?? x.k1) * H > t - 0.5);
    // 1. toestellen verschijnen zodra er een standplaats vrij is, aanvragen komen binnen
    for (const f of fl) {
      if (f.state === 'soon' && t >= f.std - 50) { if (assignGate(f, t)) { f.state = 'gate'; f.gateFrom = t; } else if (t - f.ready > MAX_WAIT) { f.state = 'geannuleerd'; f.cancelT = t; } }
      if (f.state === 'gate' && !f.known) {
        const late = Math.max(f.std - 40, f.ready + f.late);
        const at = ice && f.complies ? Math.min(f.std - p.deadline, late) : late;
        if (t >= at) { f.known = true; f.reqT = t; if (f.need) events.push({ t, kind: 'aanvraag', f: f.i }); }
      }
    }
    // 2. herplannen (ICE HOUSE) of continu op volgorde van druk (vandaag)
    if (ice ? t >= nextPlan : true) {
      const cand = fl.filter((f) => f.state === 'gate' && !f.busy && (ice ? (f.known ? f.need : f.forecast) && f.std - t < 180 : f.known && f.need));
      cand.forEach((f) => { f.s = score(f, t); f.listed = true; });
      order = cand.sort((a, b) => b.s - a.s);
      if (ice) { nextPlan = t + p.replan; plans++; events.push({ t, kind: 'plan', n: cand.length }); }
    } else for (const f of fl) if (f.state === 'gate' && f.known && f.need && !f.listed) { f.listed = true; f.redo ? order.unshift(f) : order.push(f); }
    // 3. lopende jobs
    for (let k = jobs.length - 1; k >= 0; k--) {
      const j = jobs[k], f = j.f;
      if (j.phase === 'onderweg' && t >= j.arr) {
        if (!f.need && (f.known || t >= f.ready)) { // voorspeld maar niet nodig: verloren rit
          j.trucks.forEach((x) => { x.wasted = (x.wasted || 0) + 1; }); j.free = t + 1; j.phase = 'klaar'; f.known = true; f.busy = false; continue;
        }
        if (f.need && t >= f.ready && f.known && inTime(f, t, f.from)) {
          j.phase = 'spuiten'; j.end = spray(f, t, f.from); const s = f.stand, pair = j.trucks.length > 1;
          seg(f, 'gate', f.gateFrom, t, { stand: s.i }); seg(f, 'ontijzen', t, j.end, { stand: s.i }); f.gateFrom = j.end;
          j.trucks.forEach((x, n) => { still(x, t); seg(x, 'spuiten', t, j.end, { f: f.i, pos: s.pos, dir: s.nose, orb: ORBIT[s.size], sd: n ? -1 : 1, pair }); x.work += j.end - t; x.since = j.end; x.at = pair ? { spot: n ? s.spot.R : s.spot.L, face: 'in' } : { spot: s.spot.R, face: 'uit' }; });
        }
      } else if (j.phase === 'spuiten' && t >= j.end) { f.busy = false; clear(f, j.end); j.phase = 'klaar'; j.free = t + SETUP; }
      else if (j.phase === 'klaar' && t >= j.free) { j.trucks.forEach((x) => { x.free = true; }); jobs.splice(k, 1); }
    }
    // 4. toestellen zonder ijs mogen vertrekken zodra ze klaar zijn
    for (const f of fl) if (f.state === 'gate' && !f.need && !f.busy && t >= f.ready) { f.state = 'klaar'; f.goT = t; go.push(f); }
    // 5. platform: wie mag erheen, wie wordt behandeld
    for (const f of order) {
      if (f.state !== 'gate' || f.busy || !f.need || !f.known || t < f.ready || f.retry > t) continue;
      if (!(f.handler === 'SP' || (ice && p.share))) continue;
      const n = TYPES[f.type].trucks, pad = pads.find((q) => !q.f && t >= (q.free || 0) && q.tr.length >= n); if (!pad) continue;
      const P = planePath(f.from, pad.at), go1 = PUSH + P.main / TAXI + procOf(f);
      if (ice && slotFor(t + go1 + route(pad.at, cfg.hold).len / TAXI) - (t + go1) > cond.hot * p.margin) continue;
      let tr = null; for (let d = 0; d <= 6; d += 0.25) { const x = trackToPad(P, f.type, tick(t + d)); if (!clash(x, tracks)) { tr = x; break; } }
      if (!tr) { f.retry = t + 2; continue; }
      const t0 = tr.k0 * H; tracks.push(tr); leaveStand(f, t0, t0 + PUSH); seg(f, 'taxi', t0, tr.end, { track: tr }); f.state = 'platform'; f.arr = f.padFrom = tr.end; f.pad = pad; f.from = pad.at; pad.f = f;
      events.push({ t, kind: 'toewijzing', f: f.i, truck: pad.tr[0].id });
    }
    for (const pad of pads) {
      const f = pad.f; if (!f || f.state !== 'platform') continue;
      if (f.spraying) { if (t >= f.end) { f.spraying = false; f.tr.forEach((x) => { x.backAt = t + PLAT_SETUP; }); clear(f, f.end); } continue; }
      const n = TYPES[f.type].trucks, tr = pad.tr.filter((x) => x.free).slice(0, n); if (t < f.arr || tr.length < n || !inTime(f, t, pad.at)) continue;
      f.spraying = true; f.end = spray(f, t, pad.at); seg(f, 'wacht platform', f.padFrom, t, { pad: pad.i }); seg(f, 'ontijzen', t, f.end, { platform: true, pad: pad.i }); f.padFrom = f.end; f.tr = tr;
      tr.forEach((x) => { x.free = false; still(x, t); seg(x, 'spuiten', t, f.end, { f: f.i, platform: true, pos: pad.at, dir: plat.dir, orb: ORBIT[f.type === 'W' ? 'W' : 'N'], sd: (x.at.isl - pad.i - .5) * plat.step * -plat.dir[1] > 0 ? 1 : -1, pair: n > 1, plat: platId, isl: x.at.isl }); x.work += f.end - t; x.since = f.end; });
    }
    st.forEach((x) => { if (x.backAt && t >= x.backAt) { x.free = true; x.backAt = 0; } });
    // 6. trucks toewijzen aan de gate
    for (const f of order) {
      if (f.state !== 'gate' || f.busy) continue;
      if (f.known && !f.need) continue;
      const n = TYPES[f.type].trucks, mine = (x) => !x.station && (x.h === f.handler || (ice && p.share));
      let free = trucks.filter((x) => x.free && mine(x));
      if (free.length < n) { if (f.type === 'W' && (!ice || t - f.ready > p.fair)) { const own = trucks.filter((x) => !x.off && mine(x)).length; if (own >= n) free.forEach((x) => { x.kept = t; }); } continue; }
      free = free.filter((x) => x.kept !== t); if (free.length < n) continue;
      if (ice) free.sort((a, b) => (a.h === f.handler ? 0 : 400) + far(a, f) - (b.h === f.handler ? 0 : 400) - far(b, f));
      else free.sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1));       // langst vrij, afstand onbekend bij de dispatcher
      const pick = free.slice(0, n), mins = Math.max(...pick.map((x) => far(x, f))) / DRIVE;
      if (ice && f.std > t + mins + 3) continue;                                      // nog te vroeg om te vertrekken
      if (ice && f.known && t >= f.ready && !inTime(f, t + mins, f.from)) continue;   // baan zit vol: truck elders inzetten
      // Staat er nog een truck van een vorig toestel op deze standplaats? Die maakt eerst plaats.
      const here = trucks.filter((x) => x.at.spot === f.stand.spot.L || x.at.spot === f.stand.spot.R); if (here.some((x) => !x.free)) continue;
      here.filter((x) => !pick.includes(x)).forEach((x) => truckMove(x, x.home.spot, Math.max(t, x.since), 'uit'));
      const mv = pick.filter((x) => here.includes(x)); if (mv.length && n > 1) { mv.forEach((x) => truckMove(x, x.home.spot, Math.max(t, x.since), 'uit')); continue; }
      const call = ice ? 0 : p.call;                                                    // bellen/radio zonder gedeeld overzicht (aanname)
      const arr = Math.max(...pick.map((x, i) => { x.free = false; return truckMove(x, i ? f.stand.spot.R : f.stand.spot.L, Math.max(t + call, x.since)); }));
      f.busy = true; jobs.push({ f, trucks: pick, phase: 'onderweg', arr });
      pick.forEach((x) => events.push({ t, kind: 'toewijzing', f: f.i, truck: x.id }));
    }
    // 7. naar de startbaan. Vandaag: wie eerst klaar is. ICE HOUSE deelt de holdover-tijden met skeyes: wie bijna verloopt, gaat eerst.
    const left = (f) => f.need ? cond.hot - (t - f.iceEnd) - travel(f, f.from) : 1e9;
    go.sort((a, b) => a.goT - b.goT || a.i - b.i); if (ice) go.sort((a, b) => limit(a) - limit(b));
    for (const f of [...go]) {
      if (f.retry > t) continue; const r = left(f) < 0 ? 'verlopen' : depart(f, t);
      if (r === 'vol') break;
      if (r === 'bezet') { f.retry = t + 1; continue; }
      go.splice(go.indexOf(f), 1);
      if (r === 'verlopen') { (f.exp ??= []).push(t); f.redos = (f.redos || 0) + 1; f.redo = true; f.listed = false; f.state = f.pad ? 'platform' : 'gate'; events.push({ t, kind: 'opnieuw', f: f.i }); }   // blijft staan en wordt opnieuw ontijsd
    }
    // 8. annuleren: korte vlucht wacht te lang
    for (const f of fl) if (f.state === 'gate' && !f.busy && f.need && f.type !== 'W' && t - f.ready > MAX_WAIT) { leaveStand(f, t, t + 20.5); f.state = 'geannuleerd'; f.cancelT = t; seg(f, 'geannuleerd', t, t + 20, { stand: f.stand.i }); events.push({ t, kind: 'annulatie', f: f.i }); }
    if (t > T_DEP_END && !jobs.length && fl.every((f) => f.state === 'weg' || f.state === 'geannuleerd')) break;
  }

  for (const x of trucks) seg(x, x.off ? 'uit' : 'stil', x.since, T_MAX + 60, { at: x.at });
  let sum = 0, pax = 0, ok = 0, cost45 = 0; const flown = fl.filter((f) => f.state === 'weg');
  for (const f of fl) if (f.state === 'geannuleerd') { f.delay = MAX_WAIT; sum += MAX_WAIT; pax += MAX_WAIT * TYPES[f.type].pax; }   // annulatie telt als 180 min
  for (const f of flown) {
    const direct = f.std + PUSH + route(f.stand.pos, cfg.hold).len / TAXI;
    f.delay = Math.max(0, f.off - direct); sum += f.delay; pax += f.delay * TYPES[f.type].pax; if (f.delay <= 15) ok++; if (f.delay < 30) cost45 += f.delay;
  }
  const n = fl.length || 1;
  const active = trucks.filter((x) => !x.off), win = Math.max(1, active.length * (T_DEP_END + 60 - T0));
  const iced = fl.filter((f) => f.spray > 0);
  return {
    mode, flights: fl, trucks, events, platId: plat ? platId : null, plans,
    kpi: {
      n: fl.length, need: fl.filter((f) => f.need).length, avgDelay: sum / n, totDelay: sum, paxDelay: pax / 60,
      ontime: 100 * ok / n, cancelled: fl.filter((f) => f.state === 'geannuleerd').length, unfinished: fl.filter((f) => f.state !== 'weg' && f.state !== 'geannuleerd').length,
      redo: fl.reduce((a, f) => a + (f.redos || 0), 0), iced: iced.length, icedBy: { SP: iced.filter((f) => f.handler === 'SP').length, AP: iced.filter((f) => f.handler === 'AP').length },
      maxDelay: Math.max(0, ...fl.map((f) => f.delay || 0)), wideDelay: avg(fl.filter((f) => f.type === 'W').map((f) => f.delay || 0)),
      wait: iced.length ? iced.reduce((a, f) => a + Math.max(0, f.waitDeice), 0) / iced.length : 0,
      work: 100 * active.reduce((a, x) => a + x.work, 0) / win, driveMin: active.reduce((a, x) => a + x.drive, 0), wasted: active.reduce((a, x) => a + (x.wasted || 0), 0),
      last: Math.max(0, ...flown.map((f) => f.off)),
    },
  };
}

export function compare(p) { const base = makeFlights(p); return { nu: runDay(p, 'nu', base), ice: runDay(p, 'ice', base) }; }

/** Meerdere willekeurige ochtenden: gemiddelde per werkwijze. De app telt ze één per één op, zodat het beeld niet stilvalt. */
export function manyDays(p, n = 40) { const m = tally(n); for (let s = 1; s <= n; s++) m.add(compare({ ...p, seed: s * 31 })); return m.end(); }
export function tally(n) {
  const acc = { nu: {}, ice: {} }, diffs = []; let better = 0;
  return {
    add(c) { for (const m of ['nu', 'ice']) for (const [k, v] of Object.entries(c[m].kpi)) if (typeof v === 'number') acc[m][k] = (acc[m][k] || 0) + v / n;
      diffs.push(c.nu.kpi.totDelay - c.ice.kpi.totDelay); if (c.ice.kpi.avgDelay < c.nu.kpi.avgDelay && c.ice.kpi.cancelled <= c.nu.kpi.cancelled) better++; },
    end() { diffs.sort((a, b) => a - b); return { n, better, ...acc, p10: diffs[Math.floor(n * 0.1)], p90: diffs[Math.floor(n * 0.9)] }; },
  };
}
