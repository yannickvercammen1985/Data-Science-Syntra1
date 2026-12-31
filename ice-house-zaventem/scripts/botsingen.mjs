// Zoekt botsingen in veel willekeurige ochtenden met willekeurige instellingen, ook extreme.
// Gebruik: node scripts/botsingen.mjs [aantal ochtenden] [eerste nummer]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'; import { cpus } from 'node:os'; import { writeFileSync } from 'node:fs';
import { DEFAULTS, SKEYES, compare, rng } from '../src/engine.js'; import { audit } from '../src/motion.js';
/** Willekeurige instellingen, binnen wat de bediening toelaat. */
export function randomCase(i) {
  const r = rng(i * 7 + 3), int = (a, b) => a + Math.floor(r() * (b - a + 1)), pick = (l) => l[int(0, l.length - 1)], p = structuredClone(DEFAULTS);
  Object.assign(p, { seed: int(1, 9999), iceCon: pick([0, 1, 2, 2, 3, 3]), perHour: int(8, 45), depCap: int(15, 45), skeyes: pick(Object.keys(SKEYES)), runway: pick(['25R', '07L', '07R']), platform: pick(['auto', 'auto', 'W', 'M', 'S', 'dicht']),
    bays: int(1, 4), share: r() < .4, goal: pick(['delay', 'pax', 'schema']), accuracy: int(4, 20) * 5, replan: int(2, 12) * 5, deadline: int(0, 18) * 5, onTime: int(0, 20) * 5, apShare: int(0, 20) * 5 });
  p.mix = { R: pick([0, 20, 60]), N: pick([5, 70, 100]), W: pick([0, 10, 10, 50, 100]) }; p.trucks = { SPc: int(0, 10), SPo: int(0, 10), APo: int(0, 10) }; if (r() < .3) p.off = ['SG1', 'SO2', 'AO1'].slice(0, int(1, 3)); return p;
}
if (!isMainThread) {
  for (let i = workerData.a; i < workerData.b; i += workerData.step) { const p = randomCase(i), c = compare(p); for (const m of ['nu', 'ice']) { const a = audit(c[m]); parentPort.postMessage({ i, m, n: a.n, hits: a.hits.slice(0, 4), worst: a.worst, checks: a.checks, v: c[m].flights.length, onaf: c[m].kpi.unfinished, p: a.n || c[m].kpi.unfinished ? p : 0 }); } }
} else if (process.argv[1]?.endsWith('botsingen.mjs')) {
  const N = +(process.argv[2] || 100), a = +(process.argv[3] || 1), W = Math.min(cpus().length, N); const tot = { runs: 0, vluchten: 0, checks: 0, bots: 0, onaf: 0, w: { PP: 1e9, PT: 1e9, TT: 1e9 } }; let err = 0;
  await Promise.all([...Array(W)].map((_, k) => new Promise((ok) => { const w = new Worker(new URL(import.meta.url), { workerData: { a: a + k, b: a + N, step: W } });
    w.on('message', (x) => { tot.runs++; tot.vluchten += x.v; tot.checks += x.checks; tot.bots += x.n; tot.onaf += x.onaf; for (const q in tot.w) tot.w[q] = Math.min(tot.w[q], x.worst[q] ?? 1e9); if (x.n || x.onaf) console.log(x.i, x.m, 'botsingen', x.n, 'onaf', x.onaf, JSON.stringify(x.hits), JSON.stringify(x.p)); });
    w.on('error', (e) => { err++; console.log('FOUT', e.message); }); w.on('exit', ok); })));
  console.log(`${N} ochtenden, beide werkwijzen (${tot.runs} runs), ${tot.vluchten} vluchten, ${tot.checks} vergelijkingen tussen voertuigen in elkaars buurt.\nBotsingen: ${tot.bots}. Vluchten zonder einde: ${tot.onaf}. Fouten: ${err}.\nKleinste marge: toestel-toestel ${tot.w.PP.toFixed(1)} m, toestel-truck ${tot.w.PT.toFixed(1)} m, truck-truck ${tot.w.TT.toFixed(1)} m.`);
  if (process.argv[4]) writeFileSync(process.argv[4], JSON.stringify({ ochtenden: N, runs: tot.runs, vluchten: tot.vluchten, vergelijkingen: tot.checks, botsingen: tot.bots, margeMeter: { toestelToestel: +tot.w.PP.toFixed(1), toestelTruck: +tot.w.PT.toFixed(1), truckTruck: +tot.w.TT.toFixed(1) } }, null, 1));
  process.exitCode = tot.bots || tot.onaf || err ? 1 : 0;
}
