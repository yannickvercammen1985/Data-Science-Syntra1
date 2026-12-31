// Beweging en verkeersregeling. Geen browsercode: het 3D-beeld, het model en de tests gebruiken exact dezelfde posities.
// Kern: elk toestel en elke truck krijgt vóór vertrek een volledig spoor (plaats per 3 seconden).
// Een spoor wordt pas goedgekeurd als het nergens een ander spoor raakt. Anders wacht het voertuig op een veilige plek.
import { STANDS, PLATFORMS, CONFIGS, ORBIT, PAD, route, drive, place } from './geo.js';

export const PS = 1.3, TS = 2;                       // toestellen 1,3x en trucks 2x zo groot getekend, voor leesbaarheid
export const DIM = { R: { L: 36, span: 29, r: 1.6 }, N: { L: 38, span: 36, r: 2.0 }, W: { L: 60, span: 58, r: 2.8 } };
export const TRUCK = { L: 7.5 * TS, W: 2.5 * TS };
export const H = 0.05, PUSH = 4, TAXI = 500, DRIVE = 417, LINEUP = 0.5, CLIMB = 3.4;
const TAU = 2 * Math.PI, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k, smooth = (k) => k * k * (3 - 2 * k);
export const turn = (a, b, k) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return a + d * k; };
const ang = (p, q) => Math.atan2(q[1] - p[1], q[0] - p[0]), dist = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
export const tick = (t) => Math.round(t / H);

// ---------- vormen (bolle veelhoeken, meter, neus naar +x)
export const SHAPES = Object.fromEntries(Object.entries(DIM).map(([k, d]) => {
  const L = d.L * PS, b = d.span / 2 * PS, r = d.r * PS * 1.05, w = (s) => [[L * .115, s * r], [L * .115, s * b * .4], [-L * .1, s * b], [-L * .145, s * b], [-L * .09, s * r]], t = (s) => [[-L * .39, s * r * .2], [-L * .455, s * b * .36], [-L * .49, s * b * .36], [-L * .475, s * r * .2]];
  return [k, { R: Math.hypot(L / 2, r) + .1, polys: [[[L / 2, r], [L / 2, -r], [-L / 2, -r], [-L / 2, r]], w(1), w(-1), t(1), t(-1)] }];
}));
for (const k in SHAPES) SHAPES[k].R = Math.max(...SHAPES[k].polys.flat().map((p) => Math.hypot(...p)));
const rect = (L, W) => [[L / 2, W / 2], [L / 2, -W / 2], [-L / 2, -W / 2], [-L / 2, W / 2]];
SHAPES.T = { R: Math.hypot(TRUCK.L, TRUCK.W) / 2, polys: [rect(TRUCK.L, TRUCK.W)] };
const put = (poly, q) => { const c = Math.cos(q.h), s = Math.sin(q.h); return poly.map(([x, y]) => [q.p[0] + x * c - y * s, q.p[1] + x * s + y * c]); };
/** Kleinste marge tussen twee bolle veelhoeken langs hun zijden. Negatief = ze overlappen. */
function gapOf(A, B) {
  let best = -Infinity;
  for (const [P, Q] of [[A, B], [B, A]]) for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length]; let nx = b[1] - a[1], ny = a[0] - b[0]; const l = Math.sqrt(nx * nx + ny * ny); nx /= l; ny /= l;
    let p0 = Infinity, p1 = -Infinity, q0 = Infinity, q1 = -Infinity;
    for (const v of P) { const d = v[0] * nx + v[1] * ny; if (d < p0) p0 = d; if (d > p1) p1 = d; }
    for (const v of Q) { const d = v[0] * nx + v[1] * ny; if (d < q0) q0 = d; if (d > q1) q1 = d; }
    const g = Math.max(q0 - p1, p0 - q1); if (g > best) best = g;
  }
  return best;
}
/** Marge in meter tussen twee voertuigen (type R, N, W of T). Negatief = botsing. */
export function clearance(ka, a, kb, b, stop = 20) {
  const A = SHAPES[ka], B = SHAPES[kb], d = dist(a.p, b.p) - A.R - B.R; if (d > stop) return d;
  let m = Infinity; const qa = A.polys.map((x) => put(x, a)), qb = B.polys.map((x) => put(x, b));
  for (const x of qa) for (const y of qb) m = Math.min(m, gapOf(x, y)); return m;
}

// ---------- paden: polylijn → tabel met plaats en richting, bochten afgerond
const STEP = 4;
function bake(pts, E, rev = [], side = 0, f0 = 14, f1 = 14) {
  const P = [pts[0]], V = [];
  for (let i = 1; i < pts.length; i++) { if (dist(P[P.length - 1], pts[i]) < .01) continue; if (P.length > 1 && !rev[i - 2] && !rev[i - 1] && Math.abs(turn(0, ang(P[P.length - 1], pts[i]) - ang(P[P.length - 2], P[P.length - 1]), 1)) < 1e-4) P[P.length - 1] = pts[i]; else { P.push(pts[i]); V.push(!!rev[i - 1]); } }
  const S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + dist(P[i - 1], P[i]));
  const len = S[S.length - 1], n = Math.max(1, Math.ceil(len / STEP)), X = new Float64Array(n + 1), Y = new Float64Array(n + 1), A = new Float64Array(n + 1);
  const on = (i, s) => { const k = (s - S[i - 1]) / (S[i] - S[i - 1]); return [mix(P[i - 1][0], P[i][0], k), mix(P[i - 1][1], P[i][1], k)]; };
  let last = null;
  for (let j = 0; j <= n; j++) {
    const s = len * j / n; let i = 1; while (i < P.length - 1 && s > S[i]) i++;
    let p = on(i, s), dir = ang(P[i - 1], P[i]), rv = V[i - 1] ? Math.PI : 0, h = dir + rv;
    for (const v of [i - 1, i]) if (v > 0 && v < P.length - 1) {
      const e = Math.min(E, (S[v] - S[v - 1]) / 2, (S[v + 1] - S[v]) / 2); if (Math.abs(s - S[v]) > e) continue;
      const k = (s - S[v] + e) / (2 * e), a = on(v, S[v] - e), b = on(v + 1, S[v] + e), d0 = ang(P[v - 1], P[v]), d1 = ang(P[v], P[v + 1]);
      p = [(1 - k) ** 2 * a[0] + 2 * k * (1 - k) * P[v][0] + k * k * b[0], (1 - k) ** 2 * a[1] + 2 * k * (1 - k) * P[v][1] + k * k * b[1]];
      dir = turn(d0, d1, k); h = turn(d0 + (V[v - 1] ? Math.PI : 0), d1 + (V[v] ? Math.PI : 0), k);
    }
    if (side) { const o = side * clamp(Math.min(s / f0, (len - s) / f1)); p = [p[0] + Math.sin(dir) * o, p[1] - Math.cos(dir) * o]; }
    if (last !== null) h = turn(last, h, 1); last = h; X[j] = p[0]; Y[j] = p[1]; A[j] = h;
  }
  return { len, n, X, Y, A };
}
const look = (T, s, o) => { const x = clamp(s / T.len) * T.n, i = Math.min(T.n - 1, Math.floor(x)), k = x - i; o[0] = mix(T.X[i], T.X[i + 1], k); o[1] = mix(T.Y[i], T.Y[i + 1], k); o[2] = mix(T.A[i], T.A[i + 1], k); return o; };

const paths = new Map(), memo = (k, f) => { let v = paths.get(k); if (!v) paths.set(k, v = f()); return v; };
/** Pad van standplaats of platformplaats naar wachtpunt+baan of naar een platformplaats. */
export function planePath(from, to, runway) {
  return memo('P' + from + '>' + to + (runway || ''), () => {
    const r = route(from, to), st = STANDS.find((s) => s.pos === from), l0 = st ? dist(st.pos, st.lane) : 0, pts = st ? r.pts.slice(1) : r.pts, main = pts.length > 1 ? pts.reduce((a, p, i) => i ? a + dist(pts[i - 1], p) : 0, 0) : 0, all = [...pts]; let c = null;
    if (runway) { c = CONFIGS[runway]; all.push(c.start, [c.start[0] + c.dir[0] * 120, c.start[1] + c.dir[1] * 120]); }
    return { st, l0, main, T: bake(all, 30), c, up: c ? dist(c.hold, c.start) : 0, len: r.len };
  });
}

// ---------- sporen
const O = [0, 0, 0];
const mkTrack = (k0, n, kind) => ({ k0, k1: k0 + n - 1, kind, X: new Float32Array(n), Y: new Float32Array(n), A: new Float32Array(n), R: SHAPES[kind].R });
const save = (tr, i, x, y, a) => { tr.X[i] = x; tr.Y[i] = y; tr.A[i] = a; };
/** Plaats op tijdstip t, vloeiend tussen twee punten van het spoor. */
export function onTrack(tr, t) { const x = clamp(t / H - tr.k0, 0, tr.k1 - tr.k0); if (tr.exact) { const o = tr.exact(x, [0, 0, 0]); return { p: [o[0], o[1]], h: o[2] }; }
  const i = Math.min(Math.floor(x), Math.max(0, tr.k1 - tr.k0 - 1)), k = x - i, j = Math.min(i + 1, tr.k1 - tr.k0); return { p: [mix(tr.X[i], tr.X[j], k), mix(tr.Y[i], tr.Y[j], k)], h: turn(tr.A[i], tr.A[j], k) }; }
const pushPose = (P, k, o) => { const st = P.st, e = smooth(clamp(k * 1.25)), h0 = Math.atan2(st.nose[1], st.nose[0]); o[0] = mix(st.pos[0], st.lane[0], e); o[1] = mix(st.pos[1], st.lane[1], e); o[2] = turn(h0, P.T.A[0], smooth(clamp((k - .5) * 2))); };
/** Spoor naar een platformplaats. */
export function trackToPad(P, type, k0) {
  const push = P.st ? PUSH : 0, dur = push + P.main / TAXI, n = Math.ceil(dur / H) + 1, tr = mkTrack(k0, n, type);
  for (let i = 0; i < n; i++) { const m = i * H; if (m < push) pushPose(P, m / push, O); else look(P.T, (m - push) * TAXI, O); save(tr, i, O[0], O[1], O[2]); }
  tr.end = (k0 + n - 1) * H; return tr;
}
/** Spoor naar de startbaan. pred = toestel dat ervoor start; T = eigen starttijd. Rem = resterende afstand tot het wachtpunt. */
export function trackToRunway(P, type, k0, T, pred) {
  const push = P.st ? PUSH : 0, t0 = k0 * H, n = Math.ceil((T + CLIMB - t0) / H) + 1, tr = mkTrack(k0, n, type), gap = pred ? (DIM[pred.type].L + DIM[type].L) * PS / 2 + 14 : 0, c = P.c, hr = Math.atan2(c.dir[1], c.dir[0]);
  tr.D = new Float32Array(n); tr.T = T; tr.type = type;
  for (let i = 0; i < n; i++) {
    const m = i * H, t = t0 + m; let d;
    if (m < push) { pushPose(P, m / push, O); d = P.main; }
    else if (t < T) { d = Math.max(0, P.main - (m - push) * TAXI); if (pred) { const pi = k0 + i - pred.k0, lim = (pi > pred.k1 - pred.k0 ? -1e4 : pi < 0 ? -1e4 : pred.D[pi]) + gap; if (lim > d) { d = Math.min(P.main, lim); } } if (i) { if (d > tr.D[i - 1] + .01) return null; d = Math.max(d, tr.D[i - 1] - TAXI * 1.3 * H); } look(P.T, P.main - d, O); }
    else if (t < T + H && tr.D[i - 1] > TAXI * 1.3 * H + .5) return null; else if (t < T + LINEUP) { d = -(t - T) / LINEUP * P.up; look(P.T, P.main - d, O); }
    else { const q = t - T - LINEUP, x = 1350 * q * q; d = -P.up - x; if (x < 60) look(P.T, P.main - d, O); else { O[0] = c.start[0] + c.dir[0] * x; O[1] = c.start[1] + c.dir[1] * x; O[2] = hr; } }
    tr.D[i] = d; save(tr, i, O[0], O[1], O[2]);
  }
  tr.kc = tick(T + 1.8); return tr;                     // na 1,8 min is het toestel in de lucht: geen controle meer
}
/** Spoor van een truck over de dienstweg. spot: { at, road, depot? }, face 'in' of 'uit' = neus van of naar de weg. */
export function truckPath(a, face, b) {
  return memo('T' + a.at + face + '>' + b.at, () => { const r = drive(a.at, b.at), rev = r.pts.slice(1).map(() => false); if (b.depot) rev[rev.length - 1] = true; return { T: bake(r.pts, 7, rev, 3, a.depot ? 28 : 14, b.depot ? 28 : 14), len: r.len, turn: face === 'in' }; });
}
export function trackTruck(P, k0, wait) {
  const w = Math.round(wait / H), r = P.turn ? 8 : 0, exact = (i, o) => { look(P.T, Math.max(0, i - w - r) * H * DRIVE, o); if (r) o[2] -= Math.PI * (1 - clamp((i - w) / r)); return o; }, n = w + r + Math.ceil(P.len / DRIVE / H) + 1, tr = mkTrack(k0, n, 'T');
  // staat de truck met de neus naar het toestel, dan keert hij eerst ter plaatse
  for (let i = 0; i < n; i++) { exact(i, O); save(tr, i, O[0], O[1], O[2]); }
  tr.exact = exact;                                     // krappe bochten: plaats tussen twee punten exact uit het pad
  tr.ks = k0 + w; tr.go = (k0 + w) * H; tr.end = (k0 + n - 1) * H; return tr;
}

// ---------- verkeersregeling: raakt dit spoor een ander?
const pa = { p: [0, 0], h: 0 }, pb = { p: [0, 0], h: 0 };
const read = (tr, k, f, o) => { if (tr.exact) { tr.exact(k - tr.k0 + f, O); o.p[0] = O[0]; o.p[1] = O[1]; o.h = O[2]; return; } const i = k - tr.k0, j = Math.min(i + 1, tr.k1 - tr.k0); o.p[0] = mix(tr.X[i], tr.X[j], f); o.p[1] = mix(tr.Y[i], tr.Y[j], f); o.h = turn(tr.A[i], tr.A[j], f); };
const VMAX = { T: DRIVE * H, P: TAXI * H * 2.2 };
const BOX = Object.fromEntries([...Object.entries(DIM).map(([k, d]) => [k, [d.L * PS / 2, d.span * PS / 2]]), ['T', [TRUCK.L / 2, TRUCK.W / 2]]]);
/** Snelle voorcontrole: marge tussen de twee omhullende rechthoeken. */
function boxGap(ka, a, kb, b) {
  const [la, wa] = BOX[ka], [lb, wb] = BOX[kb], dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], ca = Math.cos(a.h), sa = Math.sin(a.h), cb = Math.cos(b.h), sb = Math.sin(b.h), c = Math.abs(ca * cb + sa * sb), s = Math.abs(ca * sb - sa * cb);
  return Math.max(Math.abs(dx * ca + dy * sa) - la - lb * c - wb * s, Math.abs(dy * ca - dx * sa) - wa - lb * s - wb * c, Math.abs(dx * cb + dy * sb) - lb - la * c - wa * s, Math.abs(dy * cb - dx * sb) - wb - la * s - wa * c);
}
export function clash(tr, all, first) {
  for (let q = first ? -1 : 0; q < all.length; q++) {
    const o = q < 0 ? first : all[q]; if (o === tr || (q >= 0 && o === first)) continue; const a = Math.max(tr.ks ?? tr.k0, o.ks ?? o.k0), b = Math.min(tr.kc ?? tr.k1, o.kc ?? o.k1); if (a > b) continue;
    const m = tr.kind === 'T' || o.kind === 'T' ? (tr.kind === o.kind ? .8 : 3) : 7, lim = tr.R + o.R + m, step = (tr.kind === 'T' ? VMAX.T : VMAX.P) + (o.kind === 'T' ? VMAX.T : VMAX.P);
    for (let k = a; k <= b;) {
      const i = k - tr.k0, j = k - o.k0, dx = tr.X[i] - o.X[j], dy = tr.Y[i] - o.Y[j], d = Math.sqrt(dx * dx + dy * dy) - lim;
      if (d > step) { k += Math.floor(d / step); continue; }
      // dichtbij: hoe kleiner de marge, hoe fijner de stap, zodat niets tussen twee controles door glipt
      for (let f = 0; f < 1;) { read(tr, k, f, pa); read(o, k, f, pb); let g = boxGap(tr.kind, pa, o.kind, pb); if (g < m && (tr.kind === 'T') !== (o.kind === 'T')) g = clearance(tr.kind, pa, o.kind, pb, m + 5); if (g < m) return o; f += Math.max(m / step, (g - m) / (step * 2)); } k++;
    }
  }
  return null;
}

// ---------- poses voor beeld en test
/** Waar staat een truck die stilstaat? */
export function spotPose(at) {
  const s = at.spot; if (at.isl !== undefined) return islandPose(at.plat, at.isl);
  if (s.depot) return { p: s.at, h: ang(s.at, s.road) };
  const h = Math.atan2(s.road[1] - s.at[1], s.road[0] - s.at[0]); return { p: s.at, h: at.face === 'in' ? h + Math.PI : h };
}
const islandPose = (pl, i) => { const P = PLATFORMS[pl]; return { p: [P.pads[0].at[0] + P.step * (i - .5), P.at[1]], h: Math.atan2(-P.dir[1], -P.dir[0]) }; };
/** Truck aan het werk: rijdt rond het toestel, met de lengte langs de romp. */
function workPose(s, t) {
  const k = clamp((t - s.t0) / (s.t1 - s.t0)), [rx, ry] = s.orb, sd = s.sd, A = 1, far = 2.8; let a, w = 1;
  const kk = s.isl !== undefined ? clamp((k - .07) / .86) : k; if (s.isl !== undefined) w = smooth(clamp(Math.min(k, 1 - k) / .07));
  if (s.pair) a = A + (far - A) * smooth(1 - Math.abs(2 * kk - 1)); else a = A + (s.isl !== undefined ? TAU : TAU - 2 * A) * kk;
  const h0 = Math.atan2(s.dir[1], s.dir[0]), p = place(s.pos, s.dir, rx * Math.cos(a), sd * ry * Math.sin(a)), h = h0 + sd * Math.atan2(ry * Math.cos(a), -rx * Math.sin(a));
  if (w === 1) return { p, h }; const i = islandPose(s.plat, s.isl); return { p: [mix(i.p[0], p[0], w), mix(i.p[1], p[1], w)], h: turn(i.h, h, w) };
}
export const segAt = (o, t) => { const s = o.segs; let i = o._i || 0; if (i >= s.length || s[i].t0 > t) i = 0; while (i < s.length - 1 && t >= s[i].t1) i++; o._i = i; return s[i]; };
export function flightPose(run, f, t) {
  const s = segAt(f, t); if (!s || t < s.t0 - 1e-6 || t > s.t1 + 1e-6) return null;
  if (s.track) { const q = onTrack(s.track, t); q.y = 0; q.s = s; if (s.kind === 'start') { const m = t - s.t0 - LINEUP, x = m > 0 ? 1350 * m * m : 0, a = Math.max(0, x - 1500); q.y = a * .017 + a * a * .0000045; q.pitch = clamp((x - 1350) / 500) * .2; } return q; }
  if (s.pad !== undefined) { const P = PLATFORMS[run.platId]; return { p: P.pads[s.pad].at, h: Math.atan2(P.dir[1], P.dir[0]), y: 0, s }; }
  const st = STANDS[s.stand]; return { p: st.pos, h: Math.atan2(st.nose[1], st.nose[0]), y: 0, s };
}
export function truckPose(run, x, t) {
  const s = segAt(x, t); if (!s) return null;
  if (s.kind === 'rijden') return { ...onTrack(s.track, t), s };
  if (s.kind === 'spuiten') return { ...workPose(s, t), s };
  return { ...spotPose(s.at), s, off: s.kind === 'uit' };
}
/** Zoek botsingen in een hele ochtend. Kijkt naar álle toestellen en trucks samen, elke `dt` minuten. */
export function audit(run, dt = 0.02, t0 = 300, t1 = 1100, keep = 20) {
  const hits = [], worst = { PP: Infinity, PT: Infinity, TT: Infinity }, seen = new Set(), F = run.flights, X = run.trucks; let n = 0;
  for (let t = t0 + .013; t < t1; t += dt) {
    const l = []; for (const f of F) { if (!f.segs.length || t < f.segs[0].t0 || t > f.segs[f.segs.length - 1].t1) continue; const q = flightPose(run, f, t); if (q && q.y < 8) l.push([f.type, q, f.id, q.s.kind, (z) => flightPose(run, f, z), q.s.kind === 'taxi' ? TAXI * 1.3 : q.s.kind === 'start' ? 900 : 0]); }
    for (const x of X) { const q = truckPose(run, x, t); if (q) l.push(['T', q, x.id, q.s.kind, (z) => truckPose(run, x, z), q.s.kind === 'rijden' ? DRIVE : 0]); }
    l.sort((a, b) => a[1].p[0] - b[1].p[0]);
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      const A = l[i], B = l[j]; if (B[1].p[0] - A[1].p[0] > 110) break; if (Math.abs(A[1].p[1] - B[1].p[1]) > 110) continue; n++;
      let c = clearance(A[0], A[1], B[0], B[1], 10); const v = A[5] + B[5];
      // rijdt er iemand dichtbij, kijk dan ook tussen twee tijdstippen in
      if (v && c > 0 && c < v * dt + 2) for (let z = 1, q = Math.ceil(v * dt / .8); z < q; z++) { const a = A[4](t + dt * z / q), b = B[4](t + dt * z / q); if (a && b) { c = Math.min(c, clearance(A[0], a, B[0], b, 10)); n++; } }
      const k = A[0] === 'T' ? (B[0] === 'T' ? 'TT' : 'PT') : B[0] === 'T' ? 'PT' : 'PP'; if (c < worst[k]) worst[k] = c;
      if (c < 0) { const id = A[2] + B[2]; if (!seen.has(id)) { seen.add(id); if (hits.length < keep) hits.push({ t: +t.toFixed(2), a: A[2] + ' ' + A[3], b: B[2] + ' ' + B[3], c: +c.toFixed(1), at: A[1].p.map(Math.round) }); } }
    }
  }
  return { hits, n: seen.size, worst, checks: n };
}
export { ORBIT, PAD };
