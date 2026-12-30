import { build } from 'esbuild'; import { copyFileSync, mkdirSync } from 'node:fs';
mkdirSync('assets/fonts', { recursive: true });
await build({ entryPoints: ['src/app.js'], bundle: true, minify: true, format: 'esm', target: 'es2021', outfile: 'assets/sim.js', legalComments: 'linked' });
for (const f of ['style.css', 'sim.css', 'deck.css']) try { copyFileSync('src/' + f, 'assets/' + f); } catch {}
const F = 'node_modules/@fontsource/ibm-plex-';
copyFileSync(F + 'sans/files/ibm-plex-sans-latin-400-normal.woff2', 'assets/fonts/sans-400.woff2'); copyFileSync(F + 'sans/files/ibm-plex-sans-latin-600-normal.woff2', 'assets/fonts/sans-600.woff2'); copyFileSync(F + 'mono/files/ibm-plex-mono-latin-400-normal.woff2', 'assets/fonts/mono-400.woff2');
