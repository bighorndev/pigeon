// Builds the site into dist/: plain files, no server. data/launch.json wins over data/rehearsal.json when it exists.
//   node scripts/build.mjs
//   VC_LOGIN=<vercel config folder> VC_SCOPE=<team> [VC_PROJECT=<id> VC_ORG=<id>] SITE=https://... node scripts/build.mjs --send
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { Brain } from '../core/brain.js';
import { glyph, widthOf } from '../core/font.js';
import { verify } from '../core/world.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(ROOT, 'dist'), DATA = join(ROOT, 'data'), die = (m) => { console.error(m); process.exit(1); };
const file = existsSync(join(DATA, 'launch.json')) ? 'launch.json' : 'rehearsal.json', run = JSON.parse(readFileSync(join(DATA, file))), brain = JSON.parse(readFileSync(join(DATA, 'brain.json')));
const ok = verify(run, Brain.load(brain)); if (!ok.ok) die(`${file} does not replay: ${ok.why}`); // never publish a recording that does not check out
rmSync(OUT, { recursive: true, force: true }); mkdirSync(join(OUT, 'data'), { recursive: true });
for (const d of ['fonts', 'img']) cpSync(join(ROOT, 'web', d), join(OUT, d), { recursive: true });
for (const f of ['site.css', 'theme.js']) cpSync(join(ROOT, 'web', f), join(OUT, f));
cpSync(join(DATA, file), join(OUT, 'data', 'run.json')); for (const f of ['brain.json', 'training.json', 'pecks.json']) if (existsSync(join(DATA, f))) cpSync(join(DATA, f), join(OUT, 'data', f));
buildSync({ entryPoints: [join(ROOT, 'web', 'src', 'app.js')], bundle: true, minify: true, format: 'esm', target: 'es2022', outfile: join(OUT, 'app.js'), legalComments: 'none' });
const COINS = join(DATA, 'coins'), coins = existsSync(join(COINS, 'list.json')) ? JSON.parse(readFileSync(join(COINS, 'list.json'))) : [];
if (existsSync(COINS)) cpSync(COINS, join(OUT, 'coins'), { recursive: true });
writeFileSync(join(OUT, 'data', 'coins.json'), JSON.stringify(coins));
for (const c of coins) { const r = verify(JSON.parse(readFileSync(join(COINS, `${c.ticker}.run.json`))), Brain.load(brain)); if (!r.ok) die(`$${c.ticker} does not replay: ${r.why}`); }
const SITE = process.env.SITE || '', og = SITE ? `<meta property="og:title" content="PIGEON: a pigeon with a computer and a wallet">\n<meta property="og:description" content="It reads the screen, pecks the keys and tries to launch its own coin. Every peck is recorded.">\n<meta property="og:url" content="${SITE}/">\n<meta property="og:image" content="${SITE}/img/card.jpg">\n<meta name="twitter:card" content="summary_large_image">\n<link rel="canonical" href="${SITE}/">` : '';
if (existsSync(join(ROOT, 'brand', 'card.jpg'))) cpSync(join(ROOT, 'brand', 'card.jpg'), join(OUT, 'img', 'card.jpg'));
/** A word in the pigeon's own screen letters, one square a pixel. */
const pixels = (word) => { let d = '', x = 0; for (const ch of word) { const g = glyph(ch); g.forEach((c, i) => { for (let j = 0; j < 7; j += 1) if ((c >> j) & 1) d += `M${x + i} ${j}h1v1h-1z`; }); x += g.length + 1; } return `<svg viewBox="0 0 ${widthOf(word)} 7" aria-hidden="true" shape-rendering="crispEdges"><path d="${d}"/></svg>`; };
writeFileSync(join(OUT, 'index.html'), readFileSync(join(ROOT, 'web', 'index.html'), 'utf8').replace('<!--og-->', () => og).replace('<!--wordmark-->', () => pixels('PIGEON')));
const cache = (v) => [{ key: 'Cache-Control', value: v }];
writeFileSync(join(OUT, 'vercel.json'), JSON.stringify({ framework: null, buildCommand: null, installCommand: null, outputDirectory: '.', headers: [
  { source: '/(.*)', headers: [{ key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" }, { key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }] },
  { source: '/(fonts|img)/(.*)', headers: cache('public, max-age=86400') }, { source: '/coins/(.*)', headers: [...cache('public, max-age=300'), { key: 'Access-Control-Allow-Origin', value: '*' }] }, { source: '/(data/.*|app.js|site.css)', headers: cache('public, max-age=60, must-revalidate') },
] }, null, 2));
console.log(`dist/ is ready from ${file}: ${ok.pecks} pecks, replay matches`);
if (process.argv.includes('--send')) {
  const { VC_LOGIN, VC_SCOPE, VC_PROJECT, VC_ORG } = process.env; if (!VC_LOGIN || !VC_SCOPE || !VC_PROJECT || !VC_ORG) die('Set VC_LOGIN, VC_SCOPE, VC_PROJECT and VC_ORG: this script does not guess the account.');
  const tmp = mkdtempSync(join(tmpdir(), 'pigeon-out-')); cpSync(OUT, tmp, { recursive: true });
  const r = spawnSync('npx', ['vercel', 'deploy', '--prod', '--yes', '-Q', `"${VC_LOGIN}"`, '--scope', VC_SCOPE], { cwd: tmp, timeout: 240_000, shell: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, CI: '1', MSYS_NO_PATHCONV: '1', VERCEL_ORG_ID: VC_ORG, VERCEL_PROJECT_ID: VC_PROJECT } });
  console.log(r.stdout.trim()); if (r.status !== 0) die('The publish failed.');
}
