// npm test
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { Brain } from '../core/brain.js';
import { NAME, OWN, answered, draw, fresh, left, peck } from '../core/desktop.js';
import { sha256 } from '../core/num.js';
import { World, verify } from '../core/world.js';
import { base58, budget, create, key, keypair, memo, message, signed } from '../launch/solana.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url)));
const brain = Brain.load(read('brain.json')), runs = ['rehearsal.json', 'launch.json'].filter((f) => existsSync(new URL(`../data/${f}`, import.meta.url)));
/** Peck the middle of the thing with this label. */
const press = (s, label) => { const scr = draw(s), q = scr.shapes.findLast((z) => z.label === label); assert.ok(q, `no ${label} on the screen`); return peck(s, scr, q.x, q.y); };
const spell = (s, word) => [...word].reduce((d, ch) => press(d, `the ${ch} key`).s, press(s, 'the name field').s);

test('our sha256 is sha256', () => { for (const s of ['', 'pigeon', 'é'.repeat(200)]) assert.equal(sha256(s), createHash('sha256').update(s).digest('hex')); });

for (const f of runs) {
  const run = read(f);
  test(`${f} replays, peck for peck`, () => assert.deepEqual(verify(run, brain), { ok: true, pecks: run.pecks, entries: run.events.length, hash: run.hash }));
  test(`${f}: changing one peck, dropping one or swapping the seed is noticed`, () => {
    const moved = structuredClone(run); moved.events[2].x += 0.1; assert.equal(verify(moved, brain).ok, false);
    const dropped = structuredClone(run); dropped.events.splice(3, 1); assert.equal(verify(dropped, brain).ok, false);
    assert.equal(verify({ ...run, seed: `${run.seed}x` }, brain).ok, false);
  });
  test(`${f}: the memo names the peck that signed, and the log's hash at that peck`, () => {
    const e = run.events.find((x) => x.sign); assert.equal(run.tx.memo, `${run.version} peck ${e.n} log ${e.hash}`); assert.equal(run.events.filter((x) => x.sign).length, 1);
  });
}
test('the same seed gives the same life, another seed another one', () => {
  const live = (seed) => { const w = new World({ brain, seed }); for (let i = 0; i < 1800; i += 1) w.tick(); return w.hash; };
  assert.equal(live('a'), live('a')); assert.notEqual(live('a'), live('b'));
});

test('the wallet signs its own coin and nothing else', () => {
  const form = fresh({ app: 'browser', page: 'launch' }), box = (s) => press(press(s, 'the Launch button').s, 'the Approve button');
  const own = box({ ...press(spell(form, NAME), 'the Done key').s, picture: OWN }); assert.equal(own.sign, true);
  const typo = box({ ...press(spell(form, 'PIGEONS'), 'the Done key').s, picture: OWN }); assert.ok(!typo.sign); assert.match(typo.did, /refused the name PIGEONS/);
  const cat = box({ ...press(spell(form, NAME), 'the Done key').s, picture: 2 }); assert.ok(!cat.sign); assert.match(cat.did, /refused cat\.png/);
  assert.ok(!press(form, 'the Launch button').sign);
  assert.equal(left(answered(own.s, { ok: true, mint: 'x' })), 0);
});

test('the second wallet signs any name but PIGEON', () => {
  const form = fresh({ app: 'browser', page: 'launch', any: true }), make = (w) => press(press({ ...press(spell(form, w), 'the Done key').s, picture: 2 }, 'the Launch button').s, 'the Approve button');
  assert.equal(make('PIGEOT').sign, true); assert.equal(make('Q').sign, undefined);
});
test('a paired coin still fits in one transaction when the main coin has a pool', () => {
  const [w, m, a, b, c, d, e] = Array.from({ length: 7 }, () => keypair()), name = 'ABCDEFGHIJ', pair = { mint: a.address, program: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', curve: b.address, pool: [c.address, d.address, e.address] };
  const tx = signed([...budget(400_000, 200_000), create({ mint: m.address, user: w.address, name, symbol: name, uri: `https://www.peckbrain.fun/coins/${name}.json`, pair }), memo(`pigeon-1 250 ${'a'.repeat(64)}`)], [w, m], a.address);
  assert.ok(tx.raw.length <= 1232, `${tx.raw.length} bytes`);
});

test('the transaction makes one coin for one wallet, with a memo', () => {
  const w = keypair(), m = keypair(), ix = create({ mint: m.address, user: w.address, name: NAME, symbol: NAME, uri: 'https://example.invalid/pigeon.json' }), msg = message(w.address, [ix, memo('hello')], keypair().address);
  assert.deepEqual(msg.signers, [w.address, m.address]); assert.equal(base58(key(w.address)), w.address);
});
