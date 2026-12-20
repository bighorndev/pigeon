// The pigeon's other coins. A second wallet signs whatever name it manages to type, paired with the main coin on pump.fun.
//   node launch/coins.mjs --cluster local [--count 2]
//       a test on a copy of Solana on this machine. Makes a stand-in main coin first. Writes nothing the site shows.
//   node launch/coins.mjs --cluster mainnet --count 5 --pair <main coin> --key keys/wallet.json --yes-real-sol
//       the real thing. It spends the wallet's SOL and can't be undone.
//
// Order of work: peck every coin out, put its picture and details on the site, then sign. Each run starts from a Solana
// block taken just before it, every attempt is counted, and each transaction carries its own log's hash.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Brain } from '../core/brain.js';
import { NAME } from '../core/desktop.js';
import { HZ, VERSION, World, verify } from '../core/world.js';
import { card } from './card.mjs';
import { budget, confirmed, create, keypair, memo, node, pairing, signed as seal } from './solana.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), args = process.argv, die = (m) => { console.error(m); process.exit(1); };
const flag = (k, d = null) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : d), real = flag('cluster', 'local') === 'mainnet', COUNT = Number(flag('count', real ? 5 : 2)), HEAT = 0.25, LONGEST = 5 * 60 * HZ;
if (!(COUNT >= 1 && COUNT <= 10)) die('--count is 1 to 10.');
if (real && !(args.includes('--yes-real-sol') && flag('key') && flag('pair'))) die('A real launch needs --pair, --key and --yes-real-sol. It spends SOL and cannot be undone.');
const SITE = real ? process.env.SITE : 'https://example.invalid'; if (real && !/^https:\/\//.test(SITE || '')) die('Set SITE to the address of the site: the coins point at pictures there.');
const rpc = node(real ? 'mainnet' : 'local'), wallet = real ? keypair(readFileSync(join(ROOT, flag('key')), 'utf8')) : keypair(), brain = Brain.load(JSON.parse(readFileSync(join(ROOT, 'data', 'brain.json'))));
const OUT = join(ROOT, 'data', real ? 'coins' : 'coins-test'), LIST = join(OUT, 'list.json'); mkdirSync(OUT, { recursive: true });
const list = existsSync(LIST) && real ? JSON.parse(readFileSync(LIST)) : [], write = (f, v) => writeFileSync(join(OUT, f), typeof v === 'string' || Buffer.isBuffer(v) ? v : JSON.stringify(v));
const balance = async () => Number((await rpc('getBalance', [wallet.address, { commitment: 'confirmed' }])).value);

/** Sign, try it out for free, send, and wait for the chain. */
async function send(instructions, signers, label) {
  const { value } = await rpc('getLatestBlockhash', [{ commitment: 'confirmed' }]), tx = seal([...budget(400_000, real ? 200_000 : 0), ...instructions], signers, value.blockhash), enc = tx.raw.toString('base64');
  const sim = await rpc('simulateTransaction', [enc, { encoding: 'base64', commitment: 'confirmed', sigVerify: false }]);
  if (sim.value.err) throw new Error(`${label}: the chain would refuse it. ${JSON.stringify(sim.value.err)}\n${(sim.value.logs || []).slice(-5).join('\n')}`);
  await rpc('sendTransaction', [enc, { encoding: 'base64', skipPreflight: true, maxRetries: 5 }]);
  const st = await confirmed(rpc, tx.signature, 60_000); if (!st) throw new Error(`${label}: not confirmed in a minute. Look up ${tx.signature} before trying again.`);
  return { signature: tx.signature, slot: st.slot, bytes: tx.raw.length };
}

/* ---------------------------------------------------------------- the coin they are paired with */
let main = flag('pair');
if (!real) { await rpc('requestAirdrop', [wallet.address, 2e9]); const m = keypair(); await send([create({ mint: m.address, user: wallet.address, name: NAME, symbol: NAME, uri: `${SITE}/pigeon.json` })], [wallet, m], 'the stand-in main coin'); main = m.address; }
const pair = await pairing(rpc, main); if (!pair) die(`${main} is not a pump.fun coin on this chain yet. Launch it first.`);
const held = await balance(); console.log(`wallet ${wallet.address}, ${held / 1e9} SOL\npaired with ${main}\n`); if (held < COUNT * 30_000_000) die(`${COUNT} coins need about ${(COUNT * 0.03).toFixed(2)} SOL in that wallet.`);

/* ---------------------------------------------------------------- pecking: nobody picks the names */
const taken = new Set([NAME, ...list.map((c) => c.ticker)]), made = [];
for (let i = 0; i < COUNT; i += 1) {
  const mint = keypair(), { value: first, context } = await rpc('getLatestBlockhash', [{ commitment: 'finalized' }]);
  for (let attempt = 1; ; attempt += 1) {
    if (attempt > 60) die('60 attempts and no new name. Try again.');
    const world = new World({ brain, seed: `${first.blockhash}:${mint.address}:${attempt}`, heat: HEAT, desk: { test: !real, any: true } }); let sign = null; world.onsign = (e) => { sign = { ...e }; };
    while (!sign && world.t < LONGEST) world.tick();
    if (!sign || taken.has(sign.ticker)) { console.log(`coin ${i + 1}, attempt ${attempt}: ${sign ? `typed ${sign.ticker}, which is taken` : 'gave up after five minutes'}`); continue; }
    taken.add(sign.ticker); made.push({ mint, world, sign, attempt, block: { hash: first.blockhash, slot: context.slot } });
    console.log(`coin ${i + 1}, attempt ${attempt}: $${sign.ticker} after ${sign.n} pecks and ${Math.round(sign.t / HZ)} s`); break;
  }
}

/* ---------------------------------------------------------------- pictures and details, on the site before the coins exist */
for (const { sign } of made) {
  write(`${sign.ticker}.png`, card(sign.ticker, sign.picture));
  write(`${sign.ticker}.json`, { name: sign.ticker, symbol: sign.ticker, description: `Typed by a virtual pigeon in ${sign.n} pecks. Paired with $${NAME}.`, image: `${SITE}/coins/${sign.ticker}.png`, website: SITE });
}
const publish = () => { if (!real) return; const r = spawnSync(process.execPath, [join(ROOT, 'scripts', 'build.mjs'), '--send'], { cwd: ROOT, stdio: 'inherit', env: process.env }); if (r.status !== 0) die('The site did not publish. Nothing has been signed that is not listed above.'); };
publish();
if (real) for (const { sign } of made) for (const end of ['json', 'png']) { const r = await fetch(`${SITE}/coins/${sign.ticker}.${end}`); if (!r.ok) die(`${r.url} answers ${r.status}. Nothing was signed.`); }

/* ---------------------------------------------------------------- signing, one at a time */
for (const { mint, world, sign, attempt, block } of made) {
  const note = `${VERSION} ${sign.n} ${sign.hash}`, before = await balance();
  const sent = await send([create({ mint: mint.address, user: wallet.address, name: sign.ticker, symbol: sign.ticker, uri: `${SITE}/coins/${sign.ticker}.json`, pair }), memo(note)], [wallet, mint], `$${sign.ticker}`);
  const answer = { t: world.t + 45, ok: true, mint: mint.address, signature: sent.signature, slot: sent.slot }; world.answers.set(answer.t, answer); while (world.t < answer.t + 5 * HZ) world.tick();
  const run = { version: VERSION, test: !real, any: true, heat: HEAT, seed: world.seed, block, attempt, brain: brain.hash, start: world.start, mint: mint.address, wallet: wallet.address, ticker: sign.ticker, picture: sign.picture, answers: [answer], events: world.events, ticks: world.t, hash: world.hash, pecks: world.n, tx: { signature: sent.signature, memo: note, peck: sign.n, slot: sent.slot, lamports: before - await balance() } };
  const ok = verify(JSON.parse(JSON.stringify(run)), brain); if (!ok.ok) console.error(`$${sign.ticker} does not replay: ${ok.why}`);
  write(`${sign.ticker}.run.json`, run);
  list.push({ mint: mint.address, ticker: sign.ticker, pair: main, signature: sent.signature, pecks: sign.n, attempt, at: new Date().toISOString() }); write('list.json', list); // after every coin, so a stop in the middle loses nothing
  console.log(`$${sign.ticker} is ${real ? 'live' : 'on the test chain'}: ${mint.address}\n  ${sent.signature}\n  ${sent.bytes} bytes, cost ${run.tx.lamports / 1e9} SOL, replay ${ok.ok ? 'matches' : 'FAILS'}`);
}
publish(); console.log(`\n${made.length} coins, ${(held - await balance()) / 1e9} SOL in all.`);
