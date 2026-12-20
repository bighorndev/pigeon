// Which screens does a brain spend its pecks on, and what does it peck there?   node train/stuck.mjs [brain.json]
import { readFileSync } from 'node:fs';
import { Brain } from '../core/brain.js';
import { Sitting, CAP } from './sitting.mjs';
import { chance } from '../core/num.js';
import { HEAT } from '../core/world.js';
const brain = Brain.load(JSON.parse(readFileSync(process.argv[2] || new URL('../data/brain.json', import.meta.url))));
const key = (d) => d.box ? `box:${d.box.kind}` : d.picker ? 'picker' : d.app !== 'browser' ? `app:${d.app}` : d.page !== 'launch' ? `page:${d.page}` : `${d.typing ? 'typing' : 'form'} "${d.name}"${d.ticker ? ' set' : ''} pic ${d.picture === 0 ? 'ok' : d.picture < 0 ? 'none' : 'wrong'}`;
const seen = new Map(); const lens = [];
for (let t = 0; t < 12; t += 1) {
  const s = new Sitting({}, chance(`stuck-${t}`));
  while (!s.desk.coin && s.pecks < CAP) { const k = key(s.desk), e = s.peck(brain, HEAT); if (!seen.has(k)) seen.set(k, { n: 0, good: 0, did: new Map() }); const r = seen.get(k); r.n += 1; r.good += e.r; r.did.set(e.label, (r.did.get(e.label) || 0) + 1); }
  lens.push(s.pecks);
}
console.log('lengths', lens.join(' '));
for (const [k, r] of [...seen].sort((a, b) => b[1].n - a[1].n).slice(0, 28)) console.log(`${String(r.n).padStart(5)}  ${(100 * r.good / r.n).toFixed(0).padStart(3)}% good  ${k.padEnd(34)} ${[...r.did].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([l, n]) => `${l} ${n}`).join(', ')}`);
