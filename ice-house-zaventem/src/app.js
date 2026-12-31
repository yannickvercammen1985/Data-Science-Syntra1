import { DEFAULTS, ICECON, TYPES, SKEYES, T0, makeFlights, runDay, compare, tally, iced } from './engine.js';
import { CONFIGS, PLATFORMS } from './geo.js';
import { createWorld } from './world.js';

const $ = (s) => document.querySelector(s), q = new URLSearchParams(location.search);
const phone = matchMedia('(max-width: 820px)').matches || matchMedia('(pointer: coarse)').matches;
const low = q.get('licht') === '1' || (phone && q.get('licht') !== '0');
const hm = (t) => String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0');
const nl = (x, d = 0) => x.toLocaleString('nl-BE', { minimumFractionDigits: d, maximumFractionDigits: d });
const p = structuredClone(DEFAULTS);
let mode = q.get('mode') === 'nu' ? 'nu' : 'ice', res, t = +(q.get('t') || 425), playing = !matchMedia('(prefers-reduced-motion: reduce)').matches, speed = 1, sel = null;
if (q.get('ijs')) p.iceCon = +q.get('ijs');
if (q.get('ui') === '0') document.body.classList.add('noui');

let world;
try { world = createWorld($('#world'), { low, keep: q.has('keep') }); }
catch (e) { $('#fail').hidden = false; $('#fail').textContent = 'De 3D-weergave start niet in deze browser (WebGL ontbreekt). De cijfers en instellingen werken wel.'; console.error(e); }

// ---------- bediening
const K = {
  iceCon: { l: 'IceCon (ijstoestand)', o: ICECON.map((x, i) => [i, `${i} · ${x.name}`]) },
  skeyes: { l: 'skeyes (luchtverkeersleiding)', o: Object.entries(SKEYES).map(([k, v]) => [k, v.name]) },
  runway: { l: 'Startbaan in gebruik', o: Object.keys(CONFIGS).map((k) => [k, 'Baan ' + k]) },
  platform: { l: 'Remote platform', o: [['auto', 'Automatisch (dichtst bij startbaan)'], ...Object.entries(PLATFORMS).map(([k, v]) => [k, v.name]), ['dicht', 'Dicht: enkel aan de gate']] },
  goal: { l: 'Doel van het plan', o: [['delay', 'Minste vertraging'], ['pax', 'Minste vertraging per passagier'], ['schema', 'Dichtst bij het vluchtschema']] },
};
const sel_ = (k) => `<label class="f"><span>${K[k].l}</span><select data-k="${k}">${K[k].o.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}</select></label>`;
const rng_ = (k, l, a, b, s, u, h = '') => `<label class="f r"><span>${l}<output data-o="${k}"></output></span><input type="range" data-k="${k}" data-u="${u}" min="${a}" max="${b}" step="${s}">${h ? `<small>${h}</small>` : ''}</label>`;
const step_ = (k, l, max, c) => `<div class="st"><span><i style="background:var(--${c})"></i>${l}</span><div><button type="button" data-s="${k}" data-d="-1" aria-label="${l}: één minder">−</button><output data-o="${k}"></output><button type="button" data-s="${k}" data-d="1" data-max="${max}" aria-label="${l}: één meer">+</button></div></div>`;
const type_ = (k) => `<div class="ty"><label class="ck"><input type="checkbox" data-type="${k}"><b>${TYPES[k].name}</b><small>${TYPES[k].ex}, ${TYPES[k].trucks} truck${TYPES[k].trucks > 1 ? 's' : ''}</small></label><input type="range" data-k="mix.${k}" min="5" max="100" step="5" aria-label="Aandeel ${TYPES[k].name}"><output data-o="mix.${k}"></output></div>`;
$('#form').innerHTML = `
<details open><summary>Weer en verkeer</summary>${sel_('iceCon')}${sel_('skeyes')}${rng_('depCap', 'Startcapaciteit skeyes', 15, 45, 1, '/uur')}${rng_('perHour', 'Vertrekken', 8, 45, 1, '/uur')}${sel_('runway')}</details>
<details open><summary>Vliegtuigen</summary>${type_('R')}${type_('N')}${type_('W')}${rng_('apShare', 'Aandeel klanten van AviaPartner', 0, 100, 5, '%')}</details>
<details open><summary>De-icing trucks</summary>${step_('trucks.SPc', 'Swissport, gesloten cabine', 10, 'sp')}${step_('trucks.SPo', 'Swissport, open bakje', 10, 'sp')}${step_('trucks.APo', 'AviaPartner, open bakje', 10, 'ap')}<small>Enkel trucks met gesloten cabine mogen op het remote platform.</small>${sel_('platform')}${rng_('bays', 'Plaatsen op het platform', 1, 4, 1, '')}</details>
<details open><summary>Regels van de ICE HOUSE</summary>${rng_('accuracy', 'Voorspelling juist', 20, 100, 5, '%', 'Hoe vaak we vooraf juist zien of een toestel ontijsd moet worden.')}${rng_('replan', 'Herplannen om de', 10, 60, 5, ' min')}${rng_('deadline', 'Deadline piloot vóór vertrek', 0, 90, 5, ' min')}${rng_('onTime', 'Piloten die de deadline halen', 0, 100, 5, '%')}<label class="ck"><input type="checkbox" data-k="share"><b>Trucks delen tussen handlers</b><small>Uit = elke airline houdt haar eigen handler</small></label>${sel_('goal')}</details>
<details><summary>Beeld</summary><label class="ck"><input type="checkbox" data-l="data" checked><b>Datalijnen</b><small>aanvragen en opdrachten</small></label><label class="ck"><input type="checkbox" data-l="snow" checked><b>Sneeuw</b></label><label class="ck"><input type="checkbox" data-l="labels" checked><b>Namen</b></label></details>
<div class="row"><button type="button" id="other">Andere ochtend</button><button type="button" id="reset">Beginwaarden</button></div>`;
const get = (k) => k.split('.').reduce((o, x) => o[x], p), set = (k, v) => { const a = k.split('.'), l = a.pop(); a.reduce((o, x) => o[x], p)[l] = v; };
const saved = { ...p.mix }; let showLabels = true;
function syncForm() {
  document.querySelectorAll('[data-k]').forEach((e) => { const v = get(e.dataset.k); if (e.type === 'checkbox') e.checked = v; else e.value = e.dataset.k.startsWith('mix.') && !v ? saved[e.dataset.k[4]] : v; });
  document.querySelectorAll('[data-type]').forEach((e) => { const on = p.mix[e.dataset.type] > 0; e.checked = on; e.closest('.ty').classList.toggle('off', !on); });
  const tot = p.mix.R + p.mix.N + p.mix.W;
  document.querySelectorAll('[data-o]').forEach((o) => { const k = o.dataset.o, i = document.querySelector(`input[data-k="${k}"]`); o.textContent = k.startsWith('mix.') ? (tot ? Math.round(100 * get(k) / tot) : 0) + '%' : get(k) + (i && i.dataset.u || ''); });
}
let tm; const later = () => { syncForm(); clearTimeout(tm); tm = setTimeout(recompute, 90); };
$('#form').addEventListener('input', (e) => { const d = e.target.dataset;
  if (d.l) { if (d.l === 'labels') showLabels = e.target.checked; else if (world) world.layers[d.l] = e.target.checked; return; }
  if (d.type) { const k = d.type; if (e.target.checked) p.mix[k] = saved[k]; else { const others = Object.keys(p.mix).filter((x) => x !== k && p.mix[x] > 0); if (!others.length) { e.target.checked = true; return; } saved[k] = p.mix[k] || saved[k]; p.mix[k] = 0; } return later(); }
  if (!d.k) return; let v = e.target.type === 'checkbox' ? e.target.checked : e.target.value; if (e.target.type === 'range' || d.k === 'iceCon') v = +v; if (d.k.startsWith('mix.')) saved[d.k[4]] = v; set(d.k, v); later(); });
$('#form').addEventListener('click', (e) => { const d = e.target.dataset; if (d.s) { set(d.s, Math.max(0, Math.min(+(d.max || 10), get(d.s) + +d.d))); later(); } });
$('#other').onclick = () => { p.seed = 1 + Math.floor(Math.random() * 9999); later(); };
$('#reset').onclick = () => { Object.assign(p, structuredClone(DEFAULTS)); Object.assign(saved, p.mix); later(); };

// ---------- rekenen
const lineOf = (r) => { const a = new Array(181).fill(0); r.flights.forEach((f) => { if (!f.need || f.reqT === undefined) return; const e = f.segs.filter((s) => s.kind === 'ontijzen').pop(), end = f.state === 'geannuleerd' ? f.cancelT : e ? e.t0 : 1200, s = Math.max(f.reqT, f.ready); for (let i = 0; i <= 180; i++) { const x = T0 + i * 3; if (x >= s && x < end) a[i]++; } }); return a; };
let lines;
function recompute() {
  res = compare(p); lines = { nu: lineOf(res.nu), ice: lineOf(res.ice) }; if (sel && sel.kind !== 'h') { sel = null; } apply(); kpis(); drawChart(); $('#many').hidden = true;
}
function apply() { if (world) { world.setRun(res[mode], p); world.setSel(null); } document.body.dataset.mode = mode; document.querySelectorAll('[data-mode]').forEach((b) => b.tagName === 'BUTTON' && b.setAttribute('aria-pressed', b.dataset.mode === mode)); card(); }
const setMode = (m) => { mode = m; apply(); kpis(); drawChart(); };
document.querySelectorAll('button[data-mode]').forEach((b) => b.onclick = () => setMode(b.dataset.mode));
function kpis() {
  const a = res.nu.kpi, b = res.ice.kpi, row = (l, x, y, d, u, less = true, tip = '') => { const diff = y - x, z = Math.abs(diff) < (d ? .05 : .5), good = less ? diff < 0 : diff > 0; return `<tr title="${tip}"><th>${l}</th><td class="${mode === 'nu' ? 'cur' : ''}">${nl(x, d)}${u}</td><td class="${mode === 'ice' ? 'cur' : ''}">${nl(y, d)}${u}</td><td class="${z ? '' : good ? 'good' : 'bad'}">${z ? '=' : (diff > 0 ? '+' : '−') + nl(Math.abs(diff), d) + (z ? '' : good ? ' ✓' : ' ✗')}</td></tr>`; };
  $('#kpi').innerHTML = `<thead><tr><th>Hele ochtend, ${a.n} vluchten</th><td>Vandaag</td><td>ICE HOUSE</td><td>Verschil</td></tr></thead><tbody>
  ${row('Vertraging per vlucht', a.avgDelay, b.avgDelay, 1, ' min', true, 'Een geannuleerde vlucht telt als 180 min')}${row('Wachten op ontijzen', a.wait, b.wait, 1, ' min')}${row('Vertrokken binnen 15 min', a.ontime, b.ontime, 0, '%', false)}${row('Langste vertraging', a.maxDelay, b.maxDelay, 0, ' min')}${row('Vertraging wide-bodies', a.wideDelay, b.wideDelay, 0, ' min', true, 'Vandaag gaan lange vluchten altijd eerst; ICE HOUSE laat iedereen na 45 min wachten voorgaan')}${row('Annuleringen', a.cancelled + a.unfinished, b.cancelled + b.unfinished, 0, '')}${row('Opnieuw ontijsd', a.redo, b.redo, 0, '', true, 'Beschermtijd (holdover) verstreken voor de start')}${row('Toestellen ontijsd', a.iced, b.iced, 0, '', false, 'Dit is de omzetbron van de handlers')}</tbody>`;
  const d = a.totDelay - b.totDelay; $('#euro').innerHTML = d > 0 ? `<b>${nl(d)} minuten minder vertraging.</b> Dat is € ${nl(Math.round(d * 45 / 1000) * 1000)} tot € ${nl(Math.round(d * 166 / 1000) * 1000)} voor de airlines, tegen 45 à 166 euro per minuut (EUROCONTROL).` : `<b>ICE HOUSE wint hier geen minuten.</b> Kijk naar annuleringen en opnieuw ontijzen: als de startbaan het knelpunt is, helpt beter plannen daar wel.`;
}
$('#run40').onclick = () => { const b = $('#run40'); b.disabled = true; const sum = tally(40), q0 = structuredClone(p); let s = 0; const step = () => { if (s < 40) { sum.add(compare({ ...q0, seed: ++s * 31 })); b.textContent = `Ochtend ${s} van 40…`; setTimeout(step, 8); return; } const m = sum.end(); b.disabled = false; b.textContent = 'Test 40 andere ochtenden'; $('#many').hidden = false;
  $('#many').innerHTML = `Gemiddeld over 40 willekeurige ochtenden: vertraging <b>${nl(m.nu.avgDelay, 1)}</b> → <b>${nl(m.ice.avgDelay, 1)} min</b> per vlucht, annuleringen <b>${nl(m.nu.cancelled, 1)}</b> → <b>${nl(m.ice.cancelled, 1)}</b>. ICE HOUSE is beter op <b>${m.better} van de 40</b> ochtenden (minder vertraging en niet meer annuleringen).`; }; step(); };

// ---------- tijdlijn
const TE = 900; const cv = $('#chart'); let hoverX = null;
function drawChart() {
  const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1; if (!r.width) return; cv.width = r.width * d; cv.height = r.height * d; const g = cv.getContext('2d'); g.scale(d, d); const w = r.width, h = r.height, x = (m) => (m - T0) / (TE - T0) * w, mx = Math.max(4, ...lines.nu, ...lines.ice), y = (v) => h - 15 - v / mx * (h - 24);
  g.font = '10.5px "IBM Plex Mono", monospace'; g.fillStyle = '#8FA3BF'; g.strokeStyle = 'rgba(143,163,191,.18)'; for (let m = T0; m <= TE; m += 60) { g.beginPath(); g.moveTo(x(m), 0); g.lineTo(x(m), h - 14); g.stroke(); if (m < TE && (w > 480 || (m / 60) % 2 === 0)) g.fillText(hm(m), x(m) + 3, h - 3); }
  const sk = SKEYES[p.skeyes].closed; if (sk) { g.fillStyle = 'rgba(255,107,107,.16)'; g.fillRect(x(sk[0]), 0, x(sk[1]) - x(sk[0]), h - 14); }
  for (const [k, c] of [['nu', '#F5A524'], ['ice', '#4CB4FF']]) { g.beginPath(); lines[k].forEach((v, i) => { const m = T0 + i * 3; if (m <= TE) i ? g.lineTo(x(m), y(v)) : g.moveTo(x(m), y(v)); }); g.strokeStyle = c; g.lineWidth = k === mode ? 2.4 : 1.4; g.globalAlpha = k === mode ? 1 : .6; g.stroke(); if (k === mode) { g.lineTo(x(TE), h - 15); g.lineTo(0, h - 15); g.globalAlpha = .13; g.fillStyle = c; g.fill(); } g.globalAlpha = 1; }
  $('#peak').textContent = `piek: ${Math.max(...lines.nu)} vandaag, ${Math.max(...lines.ice)} met ICE HOUSE`;
}
const seek = (e) => { const r = cv.getBoundingClientRect(); t = T0 + Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (TE - T0); };
cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); hoverX = 1; seek(e); }); cv.addEventListener('pointermove', (e) => { if (hoverX) seek(e); }); cv.addEventListener('pointerup', () => { hoverX = null; });
cv.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') t = Math.min(TE, t + 5); else if (e.key === 'ArrowLeft') t = Math.max(T0, t - 5); else return; e.preventDefault(); });
$('#play').onclick = () => { playing = !playing; if (t >= TE) t = T0; };
$('#speed').onchange = (e) => { speed = +e.target.value; };
document.querySelectorAll('[data-view]').forEach((b) => b.onclick = () => { sel = null; card(); world && world.goto(b.dataset.view); });

// ---------- wat gebeurt er nu? (wachtrij van de coördinator)
function status(f, r) {
  if (f.reqT === undefined || f.reqT > t || !f.need || iced(f, t)) return null; const s = f.segs.find((x) => t >= x.t0 && t < x.t1); if (!s) return null;
  const a = r.events.filter((e) => e.kind === 'toewijzing' && e.f === f.i && e.t <= t).slice(-2).map((e) => e.truck).filter((x, i, l) => l.indexOf(x) === i), tr = a.slice(-TYPES[f.type].trucks).join(' + ');
  if (s.kind === 'ontijzen') return { k: 2, s: 'ontijzen', tr, w: Math.ceil(s.t1 - t) + ' min te gaan' };
  if (s.kind === 'wacht platform' || (s.kind === 'taxi' && f.sprayStart > t)) return { k: 1, s: 'naar platform', tr, w: '' };
  if (s.kind === 'gate') { const w = t - f.ready; return { k: tr ? 1 : 0, s: tr ? 'truck toegewezen' : w > 0 ? 'wacht' : 'aangevraagd', tr, w: w > 0 ? 'klaar sinds ' + Math.round(w) + ' min' : 'klaar om ' + hm(f.ready), v: w }; }
  return null;
}
let lastPanel = 0;
function panel(now) {
  if (now - lastPanel < 220) return; lastPanel = now; const r = res[mode], l = r.flights.map((f) => ({ f, s: status(f, r) })).filter((x) => x.s).sort((a, b) => a.s.k - b.s.k || (b.s.v || 0) - (a.s.v || 0));
  const n = [0, 1, 2].map((k) => l.filter((x) => x.s.k === k).length); $('#counts').innerHTML = `<div><b>${n[0]}</b>wacht</div><div><b>${n[1]}</b>onderweg</div><div><b>${n[2]}</b>ontijzen</div>`;
  if (mode === 'ice') { const e = r.events.filter((x) => x.kind === 'plan'), next = e.find((x) => x.t > t), prev = e.filter((x) => x.t <= t).pop(); $('#plan').innerHTML = next && prev ? `Plan van ${hm(prev.t)} met ${prev.n} toestellen. Volgende herberekening over <b>${Math.ceil(next.t - t)} min</b>.` : ''; }
  else $('#plan').textContent = 'Twee dispatchers met elk een eigen lijst. Niemand ziet alle aanvragen of alle trucks.';
  const row = ({ f, s }) => `<button type="button" class="q k${s.k}" data-f="${f.i}"><i class="${f.handler.toLowerCase()}"></i><b>${f.id}</b><span>${s.s}${s.tr ? ' · ' + s.tr : ''}</span><em>${s.w}</em></button>`, show = l.slice(0, phone ? 30 : 60);
  $('#queue').innerHTML = mode === 'ice' ? show.map(row).join('') || '<p class="mut">Geen aanvragen op dit moment.</p>' : ['SP', 'AP'].map((h) => `<h4>${h === 'SP' ? 'Swissport' : 'AviaPartner'}</h4>` + (show.filter((x) => x.f.handler === h).map(row).join('') || '<p class="mut">Geen aanvragen.</p>')).join('');
}
$('#queue').addEventListener('pointerdown', (e) => { const b = e.target.closest('[data-f]'); if (b) { choose({ kind: 'f', i: +b.dataset.f }, true); } });

// ---------- aanklikken
function choose(s, fol) { sel = s; if (world) world.setSel(s && s.kind !== 'h' ? s : null, fol); if (s && s.kind === 'h' && world) world.goto('icehouse'); card(); }
function card() {
  const c = $('#card'); if (!sel) { c.hidden = true; return; } c.hidden = false; const r = res[mode]; let h = '';
  if (sel.kind === 'h') h = `<h3>ICE HOUSE</h3><p>Eén coördinator. Elke piloot vraagt hier ontijzen aan. De tool kent het weer, het vluchtplan, de plaats van elke truck en de startcapaciteit van skeyes, en maakt om de ${p.replan} minuten een nieuw plan. De coördinator keurt goed en stuurt bij.</p>${mode === 'nu' ? '<p class="mut">In de werkwijze van vandaag bestaat dit punt niet.</p>' : ''}`;
  if (sel.kind === 'f') { const f = r.flights[sel.i], s = status(f, r); h = `<h3>${f.id} <small>${TYPES[f.type].name}</small></h3><dl><dt>Gepland vertrek</dt><dd>${hm(f.std)}</dd><dt>Klant van</dt><dd>${f.handler === 'SP' ? 'Swissport' : 'AviaPartner'}</dd><dt>Ontijzen nodig</dt><dd>${f.need ? 'ja' : 'nee'}</dd>${f.need && f.reqT !== undefined ? `<dt>Aanvraag</dt><dd>${hm(f.reqT)}</dd>` : ''}<dt>Nu</dt><dd>${s ? s.s + (s.tr ? ' (' + s.tr + ')' : '') : f.off !== undefined && t > f.off ? 'vertrokken' : f.state === 'geannuleerd' && t >= f.cancelT ? 'geannuleerd' : f.need && f.iceEnd <= t ? 'ontijsd, naar de baan' : 'aan de gate of onderweg'}</dd><dt>Eindresultaat</dt><dd>${f.state === 'geannuleerd' ? 'geannuleerd om ' + hm(f.cancelT) : f.off !== undefined ? 'gestart om ' + hm(f.off) + ', ' + Math.round(f.delay) + ' min vertraging' : 'niet vertrokken'}</dd></dl>`; const o = res[mode === 'nu' ? 'ice' : 'nu'].flights[sel.i]; h += `<p class="mut">${mode === 'nu' ? 'Met ICE HOUSE' : 'Vandaag'}: ${o.state === 'geannuleerd' ? 'geannuleerd' : Math.round(o.delay || 0) + ' min vertraging'}</p>`; }
  if (sel.kind === 't') { const x = r.trucks[sel.i]; h = `<h3>Truck ${x.id}</h3><dl><dt>Van</dt><dd>${x.h === 'SP' ? 'Swissport' : 'AviaPartner'}</dd><dt>Type</dt><dd>${x.closed ? 'gesloten cabine' : 'open bakje'}</dd><dt>Post</dt><dd>${x.station ? 'vast op het platform' : 'rijdt langs de gates'}</dd><dt>Spuiten</dt><dd>${Math.round(x.work)} min deze ochtend</dd><dt>Rijden</dt><dd>${Math.round(x.drive)} min</dd></dl><button type="button" id="toggleTruck">${x.off ? 'Terug in dienst' : 'Zet buiten dienst'}</button>`; }
  c.innerHTML = h + `${sel.kind !== 'h' ? '<button type="button" id="follow">Volg</button>' : ''}<button type="button" class="x" id="close" aria-label="Sluiten">×</button>`;
  $('#close').onclick = () => choose(null); if ($('#follow')) $('#follow').onclick = () => world && world.setSel(sel, true);
  if ($('#toggleTruck')) $('#toggleTruck').onclick = () => { const x = r.trucks[sel.i], i = p.off.indexOf(x.id); i < 0 ? p.off.push(x.id) : p.off.splice(i, 1); const keep = sel; recompute(); sel = keep; card(); };
}
let down; $('#world').addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
$('#world').addEventListener('pointerup', (e) => { if (!down || !world || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return; const b = $('#world').getBoundingClientRect(); choose(world.pick(e.clientX - b.left, e.clientY - b.top)); });

// ---------- namen in beeld
const LB = $('#labels'); const els = world ? world.labels.map((l) => { const e = document.createElement('span'); e.textContent = l.id; if (l.c) e.className = l.c; LB.append(e); return e; }) : [];
function labels() { world.labels.forEach((l, i) => { const e = els[i], r = res[mode]; const ok = showLabels && !(l.nu && mode === 'ice') && !(l.c === 'hub' && mode === 'nu') && !(l.plat && l.plat !== r.platId) && !(l.rw && l.rw !== p.runway); const s = ok && world.project(l.p, l.y); if (!s || s[0] < -50 || s[1] < 0) { e.style.display = 'none'; return; } e.style.display = ''; e.style.transform = `translate(-50%,-100%) translate(${s[0].toFixed(1)}px,${s[1].toFixed(1)}px)`; e.style.opacity = Math.max(.35, Math.min(1, 1.5 - s[2] / 420)); }); }

// ---------- rondleiding
const TOUR = [
  { h: 'Vandaag: twee eilanden', x: 'Elke piloot belt zijn eigen handler. Elke dispatcher ziet alleen zijn eigen lijst en trucks. Toestellen staan klaar, maar de truck moet nog komen.', a: { mode: 'nu', view: 'overzicht', t: 440 } },
  { h: 'ICE HOUSE: één plek', x: 'Alle aanvragen komen binnen bij één coördinator. De tool kiest de volgorde en de dichtste truck van de juiste handler. De contracten blijven zoals ze zijn.', a: { mode: 'ice', view: 'icehouse', t: 440 } },
  { h: 'Truck staat klaar', x: 'Omdat de piloot 45 minuten vooraf beslist, kan de truck vertrekken voor het toestel klaar is.', a: { mode: 'ice', view: 'pier', t: 452 } },
  { h: 'Remote platform', x: 'Dicht bij de startbaan blijft de bescherming tegen ijs langer geldig. Hier mogen alleen trucks met gesloten cabine werken.', a: { mode: 'ice', view: 'platform', t: 470 } },
  { h: 'Zware dag', x: 'IceCon 3: elk toestel moet ontijsd worden. Vergelijk de annuleringen in de tabel.', a: { mode: 'ice', view: 'overzicht', t: 540, set: { iceCon: 3 } } },
  { h: 'Eerlijk: de grens', x: 'Bij laag zicht laat skeyes minder starts toe. Dan wint ICE HOUSE geen minuten, wel minder annuleringen en half zo vaak dubbel ontijzen.', a: { mode: 'ice', view: 'baan', t: 540, set: { iceCon: 2, skeyes: 'zicht' } } },
]; let ti = -1;
function tour(i) { ti = i; const b = $('#tour'); if (i < 0 || i >= TOUR.length) { ti = -1; b.hidden = true; return; } const s = TOUR[i]; b.hidden = false; b.innerHTML = `<small>${i + 1} van ${TOUR.length}</small><h3>${s.h}</h3><p>${s.x}</p><div class="row"><button type="button" data-g="${i - 1}" ${i ? '' : 'disabled'}>Vorige</button><button type="button" class="pri" data-g="${i + 1}">${i < TOUR.length - 1 ? 'Volgende' : 'Klaar'}</button><button type="button" data-g="-1">Stop</button></div>`;
  Object.assign(p, structuredClone(DEFAULTS), s.a.set || {}); syncForm(); mode = s.a.mode; recompute(); t = s.a.t; playing = true; sel = null; card(); world && world.goto(s.a.view); }
$('#tour').addEventListener('click', (e) => { const g = e.target.dataset.g; if (g !== undefined) tour(+g); }); $('#startTour').onclick = () => { closeSheets(); tour(0); };

// ---------- panelen (telefoon)
const closeSheets = () => { document.querySelectorAll('.sheet').forEach((s) => s.classList.remove('open')); document.querySelectorAll('[data-sheet]').forEach((b) => b.setAttribute('aria-expanded', 'false')); };
document.querySelectorAll('[data-sheet]').forEach((b) => b.onclick = () => { const s = $('#' + b.dataset.sheet), o = s.classList.contains('open'); closeSheets(); if (!o) { s.classList.add('open'); b.setAttribute('aria-expanded', 'true'); } });

// ---------- lus
const fit = () => { const b = $('#stage').getBoundingClientRect(); world && world.resize(b.width, b.height); document.body.style.setProperty('--th', $('#time').offsetHeight + $('#tabs').offsetHeight + 'px'); if (res) drawChart(); };
addEventListener('resize', fit); syncForm(); recompute(); fit(); if (world) world.goto(q.get('view') || 'overzicht', true);
let last = performance.now(), wall = 0;
function frame(now) {
  const dt = Math.min(.1, (now - last) / 1000); last = now; wall += dt; if (playing) { t += dt * speed; if (t >= TE) { t = TE; playing = false; } }
  if (world) { world.render(t, wall); labels(); }
  $('#clock').textContent = hm(t); const pl = $('#play'); if (pl.dataset.p !== String(playing)) { pl.dataset.p = playing; pl.textContent = playing ? 'Pauze' : 'Speel'; }
  $('#head').style.left = (t - T0) / (TE - T0) * 100 + '%'; panel(now); requestAnimationFrame(frame);
}
requestAnimationFrame(frame); $('#load').remove();
window.__app = { set: (o) => { if (o.t) t = o.t; if (o.mode) setMode(o.mode); if (o.p) { Object.assign(p, o.p); syncForm(); recompute(); } if (o.play !== undefined) playing = o.play; if (o.view) world.goto(o.view, true); if (o.sel) choose(o.sel, false); }, get: () => ({ t, mode, p, res }), draw: (w) => { world.render(t, w); labels(); } };
