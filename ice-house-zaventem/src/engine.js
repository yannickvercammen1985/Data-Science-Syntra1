// Rekenmodel: één ochtend ontijzen, twee werkwijzen op exact dezelfde vluchten.
// Geen browsercode: draait in de app én in de tests (node --test).
import { STANDS, PLATFORMS, CONFIGS, DEPOT, route } from './geo.js';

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
const PUSH = 4, TAXI = 500, DRIVE = 417, SETUP = 3, PLAT_SETUP = 1.5, MAX_WAIT = 180;

const avg = (l) => l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0;
export function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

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
  const ice = mode === 'ice', R = rng(p.seed * 104729 + 5), cond = ICECON[p.iceCon], cfg = CONFIGS[p.runway], sk = SKEYES[p.skeyes];
  const sep = 60 / Math.max(4, p.depCap * sk.f);
  const platId = p.platform === 'auto' ? cfg.platform : p.platform, plat = platId === 'dicht' ? null : PLATFORMS[platId];
  const fl = base.map((f) => ({ ...f, segs: [], state: 'soon', known: false, listed: false, spray: 0, seen: false }));
  const trucks = buildTrucks(p).map((t) => ({ ...t, pos: DEPOT[t.h], free: !t.off, segs: [], since: T0 - 40, work: 0, drive: 0, station: false }));
  const events = [], occupied = new Array(STANDS.length).fill(null), jobs = [], platQ = [], hold = [], enroute = [], commit = [];
  let rwFree = 0, order = [], nextPlan = T0 - 30, plans = 0;
  // Trucks met gesloten cabine die vast op het platform staan (aantal plaatsen + 1 voor wide-bodies).
  const st = trucks.filter((t) => t.closed && !t.off).slice(0, plat ? p.bays + 1 : 0);
  st.forEach((t) => { t.station = true; t.pos = plat.at; });
  let platBusy = 0;

  const seg = (o, kind, t0, t1, extra) => o.segs.push({ kind, t0, t1, ...extra });
  const truckMove = (t, to, now) => {
    if (t.since < now) seg(t, 'stil', t.since, now, { at: t.pos });
    const r = route(t.pos, to), d = r.len / DRIVE;
    if (d > 0) { seg(t, 'rijden', now, now + d, { pts: r.pts }); t.drive += d; }
    t.pos = to; t.since = now + d; return now + d;
  };
  const taxi = (f, from, to, now, push) => {
    const r = route(from, to), d = (push ? PUSH : 0) + r.len / TAXI;
    seg(f, 'taxi', now, now + d, { pts: r.pts, push: push ? PUSH : 0 }); f.pos = to; return now + d;
  };
  const assignGate = (f) => {
    const ok = (s) => occupied[s.i] === null && (f.type !== 'W' || s.size === 'W');
    const a = STANDS.filter((s) => ok(s) && s.area.startsWith('Pier') && (f.type === 'W' || s.size === 'N')), b = a.length ? a : STANDS.filter(ok);
    const s = b.length ? b[Math.floor(f.g * b.length)] : STANDS[STANDS.length - 1 - (f.i % 24)];
    if (occupied[s.i] === null) occupied[s.i] = f; f.stand = s; f.pos = s.pos;
  };
  const leaveGate = (f, now) => { if (f.gateFrom < now) seg(f, 'gate', f.gateFrom, now, { stand: f.stand.i }); if (occupied[f.stand.i] === f) occupied[f.stand.i] = null; };
  const procOf = (f) => TYPES[f.type].proc[p.iceCon] * f.procF;
  /** Geschatte starttijd op de baan als dit toestel om `arr` aan het wachtpunt is. */
  const slotFor = (arr) => {
    const ahead = hold.length + enroute.filter((e) => e.arr <= arr).length + commit.filter((e) => e.arr <= arr).length;
    let s = Math.max(arr, rwFree + ahead * sep);
    if (sk.closed && s >= sk.closed[0] && s < sk.closed[1]) s = sk.closed[1] + ahead * sep;
    return s;
  };
  const toRunway = (f, now, push) => { const arr = taxi(f, f.pos, cfg.hold, now, push); f.state = 'naar baan'; enroute.push({ f, arr }); const c = commit.findIndex((e) => e.f === f); if (c >= 0) commit.splice(c, 1); };
  const reserve = (f, end, from, push) => commit.push({ f, arr: end + (push ? PUSH : 0) + route(from, cfg.hold).len / TAXI });
  // Alleen ICE HOUSE: pas spuiten als het toestel binnen de holdover-tijd kan vertrekken.
  const inTime = (f, now, from, push) => {
    if (!ice) return true;
    const end = now + procOf(f), arr = end + (push ? PUSH : 0) + route(from, cfg.hold).len / TAXI;
    return slotFor(arr) - end <= cond.hot * p.margin;
  };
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

  for (let t = T0 - 60; t < T_MAX; t += DT) {
    // 1. toestellen verschijnen, aanvragen komen binnen
    for (const f of fl) {
      if (f.state === 'soon' && t >= f.std - 50) { assignGate(f); f.state = 'gate'; f.gateFrom = t; }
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
          j.trucks.forEach((x) => { x.wasted = (x.wasted || 0) + 1; j.free = t + 1; }); j.phase = 'klaar'; f.known = true; f.busy = false; continue;
        }
        if (f.need && t >= f.ready && t >= (f.holdBack || 0) && f.known && inTime(f, t, f.pos, true)) {
          j.phase = 'spuiten'; j.end = t + procOf(f); f.spray++; f.sprayStart = t; f.waitDeice ??= t - f.ready; reserve(f, j.end, f.pos, true);
          leaveGate(f, t); seg(f, 'ontijzen', t, j.end, { stand: f.stand.i }); f.gateFrom = 1e9;
          j.trucks.forEach((x) => { if (x.since < t) seg(x, 'stil', x.since, t, { at: x.pos }); seg(x, 'spuiten', t, j.end, { at: x.pos, f: f.i }); x.work += j.end - t; x.since = j.end; });
        }
      } else if (j.phase === 'spuiten' && t >= j.end) { f.iceEnd = j.end; f.busy = false; toRunway(f, t, true); j.phase = 'klaar'; j.free = t + SETUP; }
      else if (j.phase === 'klaar' && t >= j.free) { j.trucks.forEach((x) => { x.free = true; }); jobs.splice(k, 1); }
    }
    // 4. toestellen zonder ijs vertrekken gewoon
    for (const f of fl) if (f.state === 'gate' && !f.need && !f.busy && t >= f.ready) { leaveGate(f, t); toRunway(f, t, true); }
    // 5. platform: wie mag erheen, wie wordt behandeld
    if (plat) {
      for (const f of order) {
        if (platQ.length >= (ice ? p.bays : p.bays + 2)) break;
        if (f.state !== 'gate' || f.busy || !f.need || !f.known || t < f.ready) continue;
        if (!(f.handler === 'SP' || (ice && p.share)) || TYPES[f.type].trucks > st.length) continue;
        const go = PUSH + route(f.pos, plat.at).len / TAXI;
        if (ice && slotFor(t + go + procOf(f) + route(plat.at, cfg.hold).len / TAXI) - (t + go + procOf(f)) > cond.hot * p.margin) continue;
        leaveGate(f, t); const arr = taxi(f, f.pos, plat.at, t, true); f.state = 'platform'; f.arr = arr; platQ.push(f);
        events.push({ t, kind: 'toewijzing', f: f.i, truck: st[0].id });
      }
      for (const f of platQ) {
        if (f.spraying || t < f.arr || platBusy >= p.bays) continue;
        const tr = st.filter((x) => x.free).slice(0, TYPES[f.type].trucks);
        if (tr.length < TYPES[f.type].trucks || !inTime(f, t, plat.at, false)) continue;
        const end = t + procOf(f); f.spraying = true; f.end = end; f.spray++; f.sprayStart = t; f.waitDeice ??= t - f.ready; f.bay = platBusy; platBusy++; reserve(f, end, plat.at, false);
        if (f.arr < t) seg(f, 'wacht platform', f.arr, t, {});
        seg(f, 'ontijzen', t, end, { platform: true, bay: f.bay }); f.tr = tr;
        tr.forEach((x) => { x.free = false; if (x.since < t) seg(x, 'stil', x.since, t, { at: x.pos }); seg(x, 'spuiten', t, end, { at: x.pos, f: f.i, platform: true, bay: f.bay }); x.work += end - t; x.since = end; });
      }
      for (let k = platQ.length - 1; k >= 0; k--) {
        const f = platQ[k];
        if (f.spraying && t >= f.end) { f.iceEnd = f.end; f.spraying = false; toRunway(f, t, false); platBusy--; platQ.splice(k, 1); f.tr.forEach((x) => { x.backAt = t + PLAT_SETUP; }); }
      }
      st.forEach((x) => { if (x.backAt && t >= x.backAt) { x.free = true; x.backAt = 0; } });
    }
    // 6. trucks toewijzen aan de gate
    for (const f of order) {
      if (f.state !== 'gate' || f.busy) continue;
      if (f.known && !f.need) continue;
      const n = TYPES[f.type].trucks;
      let free = trucks.filter((x) => x.free && !x.station && (x.h === f.handler || (ice && p.share)));
      if (free.length < n) { if (f.type === 'W' && (!ice || t - f.ready > p.fair)) { const own = trucks.filter((x) => !x.station && !x.off && (x.h === f.handler || (ice && p.share))).length; if (own >= n) free.forEach((x) => { x.kept = t; }); } continue; }
      free = free.filter((x) => x.kept !== t); if (free.length < n) continue;
      if (ice) free.sort((a, b) => (a.h === f.handler ? 0 : 400) + route(a.pos, f.pos).len - (b.h === f.handler ? 0 : 400) - route(b.pos, f.pos).len);
      else free.sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1));       // langst vrij, afstand onbekend bij de dispatcher
      const pick = free.slice(0, n), far = Math.max(...pick.map((x) => route(x.pos, f.pos).len)) / DRIVE;
      if (ice && f.std > t + far + 3) continue;                                      // nog te vroeg om te vertrekken
      if (ice && f.known && t >= f.ready && !inTime(f, t + far, f.pos, true)) continue; // baan zit vol: truck elders inzetten
      const call = ice ? 0 : p.call;                                                    // bellen/radio zonder gedeeld overzicht (aanname)
      const arr = Math.max(...pick.map((x) => { x.free = false; return truckMove(x, f.pos, t + call); }));
      f.busy = true; jobs.push({ f, trucks: pick, phase: 'onderweg', arr });
      pick.forEach((x) => events.push({ t, kind: 'toewijzing', f: f.i, truck: x.id }));
    }
    // 7. startbaan (skeyes)
    for (let k = enroute.length - 1; k >= 0; k--) if (t >= enroute[k].arr) { const { f, arr } = enroute[k]; f.state = 'wacht baan'; f.holdFrom = arr; hold.push(f); enroute.splice(k, 1); }
    const closed = sk.closed && t >= sk.closed[0] && t < sk.closed[1];
    while (hold.length && t >= rwFree && !closed) {
      // ICE HOUSE deelt de holdover-tijden met skeyes: wie bijna verloopt, mag eerst. Vandaag: volgorde van aankomst.
      let h = 0; if (ice) { let m = 8; hold.forEach((x, i) => { const left = x.need ? cond.hot - (t - x.iceEnd) : 1e9; if (left >= 0 && left < m) { m = left; h = i; } }); }
      const f = hold.splice(h, 1)[0]; if (f.holdFrom < t) seg(f, 'wacht baan', f.holdFrom, t, {});
      if (f.need && t - f.iceEnd > cond.hot) { // holdover verstreken: terug om opnieuw te ontijzen
        f.redos = (f.redos || 0) + 1; f.redo = true; f.listed = false; assignGate(f);
        const back = taxi(f, cfg.hold, f.stand.pos, t, false); f.state = 'gate'; f.gateFrom = back; f.known = true;
        events.push({ t, kind: 'opnieuw', f: f.i }); f.holdBack = back; continue;
      }
      f.state = 'weg'; f.off = t; seg(f, 'start', t, t + 1.6, {}); rwFree = t + sep;
    }
    // 8. annuleren: korte vlucht wacht te lang
    for (const f of fl) if (f.state === 'gate' && !f.busy && f.need && f.type !== 'W' && t - f.ready > MAX_WAIT) { leaveGate(f, t); f.state = 'geannuleerd'; f.cancelT = t; seg(f, 'geannuleerd', t, t + 20, { stand: f.stand.i }); events.push({ t, kind: 'annulatie', f: f.i }); }
    if (t > T_DEP_END && !jobs.length && fl.every((f) => f.state === 'weg' || f.state === 'geannuleerd')) break;
  }

  for (const x of trucks) seg(x, x.off ? 'uit' : 'stil', x.since, T_MAX + 60, { at: x.pos });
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

/** Meerdere willekeurige ochtenden: gemiddelde per werkwijze. */
export function manyDays(p, n = 40) {
  const acc = { nu: {}, ice: {} }; let better = 0; const diffs = [];
  for (let s = 1; s <= n; s++) {
    const c = compare({ ...p, seed: s * 31 });
    for (const m of ['nu', 'ice']) for (const [k, v] of Object.entries(c[m].kpi)) if (typeof v === 'number') acc[m][k] = (acc[m][k] || 0) + v / n;
    diffs.push(c.nu.kpi.totDelay - c.ice.kpi.totDelay); if (c.ice.kpi.avgDelay < c.nu.kpi.avgDelay && c.ice.kpi.cancelled <= c.nu.kpi.cancelled) better++;
  }
  diffs.sort((a, b) => a - b);
  return { n, better, ...acc, p10: diffs[Math.floor(n * 0.1)], p90: diffs[Math.floor(n * 0.9)] };
}
