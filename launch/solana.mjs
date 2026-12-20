// Just enough Solana to launch one coin, with no library: addresses, one legacy transaction, pump.fun's create and a memo.
import { createHash, createPrivateKey, generateKeyPairSync, sign } from 'node:crypto';

const SYSTEM = '11111111111111111111111111111111', BUDGET = 'ComputeBudget111111111111111111111111111111', MEMO = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', ATA = 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
export const PUMP = '6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P', MAYHEM = 'MAyhSmzXzV1pTf7LsNkrNwkWKTo4ougAJ1PPg47MD4e';

/* ---------------------------------------------------------------- base58 */
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function base58(bytes) {
  let n = 0n, out = ''; for (const b of bytes) n = (n << 8n) | BigInt(b);
  for (; n > 0n; n /= 58n) out = B58[Number(n % 58n)] + out;
  for (const b of bytes) { if (b) break; out = `1${out}`; }
  return out;
}
/** An address as its 32 bytes. */
export function key(str) {
  let n = 0n; for (const ch of str) { const i = B58.indexOf(ch); if (i < 0) throw new Error(`${str} is not base58`); n = n * 58n + BigInt(i); }
  if (n >> 256n) throw new Error(`${str} is not a Solana address`);
  return Uint8Array.from(Buffer.from(n.toString(16).padStart(64, '0'), 'hex'));
}

/* ---------------------------------------------------------------- program addresses: hashes that are not points on ed25519 */
const P = (1n << 255n) - 19n, D = 37095705934669439343138083508754565189542113879843219016388785533085940283555n;
const mod = (n) => ((n % P) + P) % P;
function power(b, e) { let r = 1n; for (b = mod(b); e > 0n; e >>= 1n) { if (e & 1n) r = r * b % P; b = b * b % P; } return r; }
function onCurve(bytes) { // x^2 = (y^2 - 1) / (d y^2 + 1) has an answer when that number is a square
  const le = Uint8Array.from(bytes); le[31] &= 127;
  let y = 0n; for (let i = 31; i >= 0; i -= 1) y = (y << 8n) | BigInt(le[i]);
  if (y >= P) return false;
  const x2 = mod((y * y - 1n) * power(D * y * y + 1n, P - 2n));
  return x2 === 0n ? !(bytes[31] & 128) : power(x2, (P - 1n) / 2n) === 1n;
}
const text = (s) => new TextEncoder().encode(s);
/** The address a program owns for these seeds (bytes, or text). */
export function pda(program, ...seeds) {
  const parts = seeds.map((s) => (typeof s === 'string' ? text(s) : s)), tail = [...key(program), ...text('ProgramDerivedAddress')];
  for (let bump = 255; bump >= 0; bump -= 1) {
    const h = createHash('sha256'); for (const p of parts) h.update(p);
    const hash = h.update(Uint8Array.from([bump, ...tail])).digest(); if (!onCurve(hash)) return base58(hash);
  }
  throw new Error('no address for those seeds');
}
const tokenAccount = (owner, mint, program = TOKEN_2022) => pda(ATA, key(owner), key(program), key(mint));

/* ---------------------------------------------------------------- instructions */
const little = (n, size) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return [...b.subarray(0, size)]; };
const word = (s) => { const b = text(s); return [...little(b.length, 4), ...b]; };
const signs = (pubkey) => ({ pubkey, signer: true, writes: true }), writes = (pubkey) => ({ pubkey, signer: false, writes: true }), reads = (pubkey) => ({ pubkey, signer: false, writes: false });
export const budget = (units, price) => [{ program: BUDGET, keys: [], data: [2, ...little(units, 4)] }, ...(price ? [{ program: BUDGET, keys: [], data: [3, ...little(price, 8)] }] : [])];
export const memo = (s) => ({ program: MEMO, keys: [], data: [...text(s)] });
const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', QUOTES = '6z6GDdfb2AjR9ZhJmAUQ5cipJCVxQvLJhB2H8mCwTFBP';
/** What pump.fun needs to pair a new coin with this one: its curve, and its pool once it has left the curve. Null if it isn't a pump.fun coin. */
export async function pairing(rpc, mint) {
  const curve = pda(PUMP, 'bonding-curve', key(mint)), [coin, c] = (await rpc('getMultipleAccounts', [[mint, curve], { encoding: 'base64', commitment: 'confirmed' }])).value;
  if (!coin || c?.owner !== PUMP || ![TOKEN, TOKEN_2022].includes(coin.owner)) return null;
  const out = { mint, program: coin.owner, curve, pool: [] };
  if (Buffer.from(c.data[0], 'base64')[48] === 1) {
    const AMM = 'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA', pool = pda(AMM, 'pool', Uint8Array.from([0, 0]), key(pda(PUMP, 'pool-authority', key(mint))), key(mint), key('So11111111111111111111111111111111111111112'));
    const p = (await rpc('getAccountInfo', [pool, { encoding: 'base64', commitment: 'confirmed' }])).value; if (!p) throw new Error(`${mint} has left its curve but has no pool yet. Try again in a minute.`);
    const b = Buffer.from(p.data[0], 'base64'); out.pool = [pool, base58(b.subarray(139, 171)), base58(b.subarray(171, 203))];
  }
  return out;
}
/** pump.fun's create_v2: a plain coin, whose creator is the wallet that pays. `pair` trades it against another pump.fun coin. */
export function create({ mint, user, name, symbol, uri, pair = null }) {
  if (text(name).length > 32 || text(symbol).length > 13 || text(uri).length > 200) throw new Error('The name, ticker or link is too long.');
  const curve = pda(PUMP, 'bonding-curve', key(mint)), vault = pda(MAYHEM, 'sol-vault');
  return {
    program: PUMP,
    keys: [signs(mint), reads(pda(PUMP, 'mint-authority')), writes(curve), writes(tokenAccount(curve, mint)), reads(pda(PUMP, 'global')), signs(user), reads(SYSTEM), reads(TOKEN_2022), reads(ATA),
      writes(MAYHEM), reads(pda(MAYHEM, 'global-params')), writes(vault), writes(pda(MAYHEM, 'mayhem-state', key(mint))), writes(tokenAccount(vault, mint)), reads(pda(PUMP, '__event_authority')), reads(PUMP),
      ...(pair ? [reads(pair.mint), writes(tokenAccount(curve, pair.mint, pair.program)), reads(pair.program), reads(QUOTES), reads(pair.curve), ...pair.pool.map(reads)] : [])],
    // after the text and the creator: no mayhem mode, no cashback, pump.fun's own creator fee, no holder reward
    data: [214, 144, 76, 236, 95, 139, 49, 180, ...word(name), ...word(symbol), ...word(uri), ...key(user), 0, 0, ...little(0, 8), 0],
  };
}

/* ---------------------------------------------------------------- one transaction, signed here */
const count = (n) => (n < 128 ? [n] : [(n & 127) | 128, n >> 7]);
/** The message bytes and who has to sign them. Accounts go: signers, then the ones it writes, then the ones it reads. */
export function message(payer, instructions, blockhash) {
  const all = new Map([[payer, signs(payer)]]);
  for (const i of instructions) for (const k of [...i.keys, reads(i.program)]) { const a = all.get(k.pubkey); all.set(k.pubkey, a ? { pubkey: k.pubkey, signer: a.signer || k.signer, writes: a.writes || k.writes } : k); }
  const rank = (k) => (k.signer ? (k.writes ? 0 : 1) : k.writes ? 2 : 3), list = [...all.values()].sort((a, b) => rank(a) - rank(b)), at = new Map(list.map((k, i) => [k.pubkey, i])), n = (r) => list.filter((k) => rank(k) === r).length;
  const bytes = [n(0) + n(1), n(1), n(3), ...count(list.length), ...list.flatMap((k) => [...key(k.pubkey)]), ...key(blockhash), ...count(instructions.length),
    ...instructions.flatMap((i) => [at.get(i.program), ...count(i.keys.length), ...i.keys.map((k) => at.get(k.pubkey)), ...count(i.data.length), ...i.data])];
  return { bytes: Uint8Array.from(bytes), signers: list.slice(0, n(0) + n(1)).map((k) => k.pubkey) };
}
const unbase58 = (str) => { let n = 0n; for (const ch of str) { const i = B58.indexOf(ch); if (i < 0) throw new Error('That key file is not a wallet key.'); n = n * 58n + BigInt(i); } return Buffer.from(n.toString(16).padStart(128, '0'), 'hex'); };
/** A keypair from a Solana CLI file (64 numbers) or a key as wallets export it (base58), or a new one. */
export function keypair(json) {
  const raw = json ? Uint8Array.from(json.trim().startsWith('[') ? JSON.parse(json) : unbase58(json.trim().replace(/^"|"$/g, ''))) : null; if (raw && raw.length !== 64) throw new Error('A keypair file is 64 numbers.');
  const secret = raw ? createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), raw.subarray(0, 32)]), format: 'der', type: 'pkcs8' }) : generateKeyPairSync('ed25519').privateKey;
  const address = base58(Buffer.from(secret.export({ format: 'jwk' }).x, 'base64url')); if (raw && address !== base58(raw.subarray(32))) throw new Error('The two halves of that keypair do not match.');
  return { address, sign: (bytes) => sign(null, bytes, secret) };
}
/** Sign with everyone the message needs. The first is the payer. */
export function signed(instructions, signers, blockhash) {
  const m = message(signers[0].address, instructions, blockhash), sigs = m.signers.map((a) => signers.find((s) => s.address === a).sign(m.bytes)), raw = Buffer.concat([Buffer.from([sigs.length]), ...sigs, m.bytes]);
  if (raw.length > 1232) throw new Error(`The transaction is ${raw.length} bytes, and 1232 is the most Solana takes.`);
  return { raw, signature: base58(sigs[0]) };
}

/* ---------------------------------------------------------------- talking to a node */
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** SOLANA_RPC_URL goes first when it is set. Local is a copy of Solana on this machine (PIGEON_CHAIN_PORT, 9711). */
export function node(cluster) {
  const urls = cluster === 'local' ? [`http://127.0.0.1:${process.env.PIGEON_CHAIN_PORT || 9711}`] : [process.env.SOLANA_RPC_URL, 'https://api.mainnet-beta.solana.com', 'https://solana-rpc.publicnode.com'].filter(Boolean);
  return async (method, params = []) => {
    let last;
    for (let round = 0; round < 3; round += 1) {
      for (const url of urls) {
        try {
          const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(12_000) }), j = await r.json();
          if (!j.error) return j.result;
          last = new Error(`${method}: ${j.error.message}`);
        } catch (e) { last = new Error(`${method}: ${e.message}`); }
      }
      await pause(400 * (round + 1));
    }
    throw last;
  };
}
/** Wait for a signature. Returns its status, or null when the time is up. */
export async function confirmed(rpc, signature, ms) {
  for (const until = Date.now() + ms; Date.now() < until; await pause(800)) {
    const s = (await rpc('getSignatureStatuses', [[signature]])).value[0];
    if (s?.err) throw new Error(`The chain refused it: ${JSON.stringify(s.err)}`);
    if (['confirmed', 'finalized'].includes(s?.confirmationStatus)) return s;
  }
  return null;
}
