// The run that counts: the pigeon, its computer and a wallet that can sign one thing.
//   node launch/launch.mjs --cluster local [--fast] [--out data/rehearsal.json]
//       a rehearsal on a copy of Solana on this machine, with pump.fun's own programs. Test SOL.
//   node launch/launch.mjs --cluster mainnet --key keys/wallet.json --uri https://... --yes-real-sol
//       the real thing. It creates $PIGEON on pump.fun with the wallet's SOL, if the pigeon gets there.
//
// What makes the recording evidence and not a story:
//   1. The seed is a Solana blockhash taken as the run starts, so the run cannot have been worked out beforehand.
//   2. Every entry in the log carries the hash of the one before it.
//   3. The transaction carries the log's hash up to the peck that signed it, in a memo, so log and launch are tied.
//   4. Anyone can run the seed again and get the same pecks (web: "Check it", or npm test).

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Brain } from '../core/brain.js';
import { NAME, OWN } from '../core/desktop.js';
import { PICTURES } from '../core/pictures.js';
import { World, HZ, VERSION, verify } from '../core/world.js';
import { budget, confirmed, create, keypair, memo, node, signed as seal } from './solana.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), args = process.argv;
const flag = (k, d = null) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : d), has = (k) => args.includes(`--${k}`);
const at = (p) => (isAbsolute(p) ? p : join(ROOT, p)), die = (m) => { console.error(m); process.exit(1); };
const cluster = flag('cluster', 'local'), real = cluster === 'mainnet', fast = has('fast') && !real;
if (!['local', 'mainnet'].includes(cluster)) die('--cluster is local or mainnet');
if (real && !(has('yes-real-sol') && flag('key') && flag('uri'))) die('A real launch needs --key, --uri and --yes-real-sol. It spends SOL and cannot be undone.');
if (real && existsSync(at('data/launch.json'))) die('data/launch.json exists: this pigeon has had its launch.');

const rpc = node(cluster), wallet = real ? keypair(readFileSync(at(flag('key')), 'utf8')) : keypair(), mint = flag('mint') ? keypair(readFileSync(at(flag('mint')), 'utf8')) : keypair();
const uri = flag('uri', 'https://example.invalid/pigeon.json'), picture = createHash('sha256').update(readFileSync(join(ROOT, 'brand', 'logo-source.png'))).digest('hex');
const brain = Brain.load(JSON.parse(readFileSync(join(ROOT, 'data', 'brain.json'))));

if (!real) await rpc('requestAirdrop', [wallet.address, 1e9]);
const before = BigInt((await rpc('getBalance', [wallet.address, { commitment: 'confirmed' }])).value);
if (before < 30_000_000n) die(`The wallet ${wallet.address} holds ${Number(before) / 1e9} SOL. A launch needs about 0.03.`);
if (real) { // read what the coin will point at before the pigeon goes near it
  const meta = await (await fetch(uri, { signal: AbortSignal.timeout(15_000) })).json().catch(() => null);
  if (meta?.name !== NAME || meta?.symbol !== NAME || !/^https:/.test(meta?.image || '')) die(`The details at ${uri} are not for ${NAME}.`);
}

/* ---------------------------------------------------------------- the start: a block nobody could have guessed */
const { value: first, context } = await rpc('getLatestBlockhash', [{ commitment: 'finalized' }]);
const seed = `${first.blockhash}:${mint.address}`, world = new World({ brain, seed, desk: { test: !real } });
const run = { version: VERSION, cluster, test: !real, seed, block: { hash: first.blockhash, slot: context.slot }, brain: brain.hash, start: world.start, startedAt: new Date().toISOString(), hz: HZ, wallet: wallet.address, mint: mint.address, uri, picture: { file: PICTURES[OWN].file, sha256: picture }, answers: [], events: world.events, ticks: 0, hash: '', attempt: Number(flag('attempt', 1)) };
const OUT = at(flag('out', real ? 'data/launch.json' : 'data/rehearsal.json')), LIVE = OUT.replace(/\.json$/, '.part.json');
mkdirSync(dirname(OUT), { recursive: true });
const save = (file) => writeFileSync(file, JSON.stringify({ ...run, ticks: world.t, hash: world.hash }));

/* ---------------------------------------------------------------- the wallet: one instruction, one coin, once */
let signed = 0, reply = null;
async function sign({ t, n, hash, ticker, picture: chosen }) {
  if (signed) throw new Error('The wallet has already signed its one coin.');
  if (ticker !== NAME || chosen !== OWN || !world.formRight) throw new Error('The form is not right.');
  signed += 1;
  const note = `${VERSION} peck ${n} log ${hash}`, { value: recent } = await rpc('getLatestBlockhash', [{ commitment: 'confirmed' }]);
  const tx = seal([...budget(400_000, real ? 200_000 : 0), create({ mint: mint.address, user: wallet.address, name: NAME, symbol: NAME, uri }), memo(note)], [wallet, mint], recent.blockhash), enc = tx.raw.toString('base64');
  const sim = await rpc('simulateTransaction', [enc, { encoding: 'base64', commitment: 'confirmed', sigVerify: false }]);
  if (sim.value.err) throw Object.assign(new Error(`The chain would refuse it: ${JSON.stringify(sim.value.err)}`), { logs: sim.value.logs });
  console.log(`${stamp(t)}  signed ${tx.signature}`);
  writeFileSync(OUT.replace(/\.json$/, '.signed.json'), JSON.stringify({ signature: tx.signature, mint: mint.address, memo: note, peck: n, t, signedAt: new Date().toISOString() })); // kept even if this stops right here
  await rpc('sendTransaction', [enc, { encoding: 'base64', skipPreflight: true, maxRetries: 5 }]);
  const st = await confirmed(rpc, tx.signature, 60_000); if (!st) throw new Error('The chain did not confirm it in a minute.');
  run.tx = { signature: tx.signature, memo: note, peck: n, slot: st.slot, lamports: null };
  return { ok: true, mint: mint.address, signature: tx.signature, slot: st.slot };
}
const stamp = (t) => { const s = t / HZ; return `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(2).padStart(5, '0')}`; };
world.onsign = (e) => { sign(e).then((r) => { reply = r; }, (err) => { console.error(err.message, (err.logs || []).slice(-6).join('\n')); signed = 0; reply = { ok: false, why: 'The chain refused it.' }; }); };

/* ---------------------------------------------------------------- time: sixty steps a second, as it happens */
console.log(`seed ${seed}\nbrain ${brain.hash}\nwallet ${wallet.address}\ncoin ${mint.address}\n`);

let shown = 0, end = Infinity; const began = performance.now(), MOST = 20 * 60 * HZ;
while (world.t < end && world.t < MOST) {
  const due = fast ? world.t + (world.waiting ? 3 : 240) : Math.floor((performance.now() - began) / 1000 * HZ);
  while (world.t < due && world.t < end) {
    if (reply) { const a = { t: world.t + 1, ...reply }; reply = null; run.answers.push(a); world.answers.set(a.t, a); if (a.ok) end = a.t + 6 * HZ; }
    world.tick();
  }
  for (; shown < world.events.length; shown += 1) { const e = world.events[shown]; console.log(e.kind === 'peck' ? `${stamp(e.t)}  ${String(e.n).padStart(3)}  (${e.x}, ${e.y})  ${e.did || `nothing, it hit ${e.on}`}` : `${stamp(e.t)}  chain: ${e.ok ? `confirmed in slot ${e.slot}` : e.why}`); }
  if (shown) save(LIVE);
  await new Promise((ok) => setTimeout(ok, fast && !world.waiting ? 0 : 30));
}
run.ticks = world.t; run.hash = world.hash; run.endedAt = new Date().toISOString(); run.pecks = world.n; run.launched = world.launched;
if (run.tx) run.tx.lamports = Number(before - BigInt((await rpc('getBalance', [wallet.address, { commitment: 'confirmed' }])).value));
save(LIVE); renameSync(LIVE, OUT);
const check = verify(JSON.parse(readFileSync(OUT)), brain);
console.log(`\n${world.launched ? 'Launched' : 'Not launched'} after ${world.n} pecks, ${world.events.filter((e) => e.kind === 'peck' && !e.did).length} of them for nothing. Saved ${OUT}\nReplayed from the seed: ${check.ok ? 'every peck matches' : check.why}`);
if (!check.ok) process.exit(1);
