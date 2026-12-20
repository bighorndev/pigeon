// The page: one pigeon, seen three ways (in 3D, on its screen, in its log). Everything shown comes from core/world.js.
import { Brain } from '../../core/brain.js';
import { H, PALETTE, W, left } from '../../core/desktop.js';
import { HZ, World, again as remake, verify } from '../../core/world.js';
import { BRAND } from './config.js';
import { stage } from './stage.js';
import { makePigeon } from './pigeon3d.js';
import { curve, options, record, tower } from './panels.js';

const $ = (id) => document.getElementById(id), el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const num = (n) => n.toLocaleString('en-GB'), short = (s, a = 4, b = 4) => (s && s.length > a + b + 1 ? `${s.slice(0, a)}…${s.slice(-b)}` : s);
const clockOf = (t) => { const s = t / HZ; return `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`; };
const get = async (f) => { const r = await fetch(`/data/${f}`); if (!r.ok) throw new Error(`${f} ${r.status}`); return r.json(); };

const [brainFile, run, training, coins] = await Promise.all([get('brain.json'), get('run.json'), get('training.json'), get('coins.json')]);
const pecks = run.test ? null : await get('pecks.json').catch(() => null);
const brain = Brain.load(brainFile), launched = !run.test && !!run.tx, txUrl = launched ? `https://solscan.io/tx/${run.tx.signature}` : '';

/* ---------------------------------------------------------------- live: the same pigeon for everyone, from a seed everyone can read */
const SITTING = 600; // seconds
const liveFrom = launched ? Date.parse(run.endedAt) : Date.UTC(2026, 11, 1), liveKey = launched ? run.tx.signature : 'practice';
const liveNow = () => { const s = Math.max(0, (Date.now() - liveFrom) / 1000); return { n: Math.floor(s / SITTING), t: Math.floor((s % SITTING) * HZ) }; };
function sitting(n) {
  const w = new World({ brain, seed: `${liveKey}:${n}`, free: true, heat: launched ? 0.55 : 0.26, desk: launched ? { test: false, coin: run.mint, picture: 0 } : { test: true } });
  if (!launched) w.onsign = ({ t }) => w.answers.set(t + 90, { t: t + 90, ok: false, why: 'The wallet is switched off.' });
  return w;
}

let mode = 'live', world, paused = false, carry = 0, last = performance.now(), liveN = -1, before = 0, shown = { events: -1, drawn: -1, thought: null };
let tape = launched ? run : null; // the recording the second tab plays: the launch, or one of its coins
function begin(m, t = 0) {
  mode = m; carry = 0; shown = { events: -1, drawn: -1, thought: null };
  if (m === 'run') { world = remake(tape, brain); while (world.t < t) world.tick(); } else { const n = liveNow().n; liveN = n; world = sitting(n); before = countBefore(n); }
  document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  $('caption').textContent = m === 'live' ? (launched ? 'The coin is out and the grain has stopped. It is still pecking.' : 'It looks at the screen, picks something and pecks it. Everyone sees the same pigeon at the same moment.') : tape.any ? `How it typed $${tape.ticker}. ${tape.pecks} pecks, at a pigeon’s speed.` : 'The launch, at the speed it happened. Nobody tells it what the buttons do.';
  $('again').hidden = m === 'live'; $('pause').hidden = m === 'live'; $('clock').hidden = m === 'live';
  $('foot').textContent = m === 'live' ? (launched ? 'Worked out in your browser from the launch transaction’s signature.' : 'Worked out in your browser, with no server in between. Its wallet is switched off.') : tape.any ? `Attempt ${tape.attempt} from Solana block ${num(tape.block.slot)}.` : `Recorded ${new Date(run.startedAt).toUTCString()}. Shown at the speed it happened.`;
  document.querySelector('.tabs').hidden = !tape; if (tape) document.querySelector('[data-mode=run]').textContent = tape.any ? `$${tape.ticker}` : 'Launch';
  hold(false); bird3d?.jump();
}
/** Pecks in the sittings before this one, from the table made after the launch. */
function countBefore(n) { if (!launched || !pecks) return 0; const i = Math.min(n, pecks.total.length - 1); return pecks.total[Math.max(0, i)] || 0; }
function hold(on) { paused = on; const b = $('pause'); b.querySelector('span').textContent = on ? 'Play' : 'Pause'; b.querySelector('use').setAttribute('href', on ? '#i-play' : '#i-pause'); }

/* ---------------------------------------------------------------- its screen */
const small = document.createElement('canvas'); small.width = W; small.height = H;
const sx = small.getContext('2d'), image = sx.createImageData(W, H), out32 = new Uint32Array(image.data.buffer), colours = Uint32Array.from(PALETTE, (h) => { const n = parseInt(h.slice(1), 16); return (255 << 24) | ((n & 255) << 16) | (n & 0xff00) | (n >> 16); });
const view = $('screen'), vx = view.getContext('2d'), K = view.width / W;
function paint() { const px = world.scr.px; for (let i = 0; i < px.length; i += 1) out32[i] = colours[px[i]]; sx.putImageData(image, 0, 0); }
function screen() {
  vx.imageSmoothingEnabled = false; vx.drawImage(small, 0, 0, view.width, view.height);
  for (const m of world.marks) { const age = (world.t - m.t) / HZ; if (age > 2.4) continue; const r = 3 + Math.min(1, age * 3) * 7; vx.globalAlpha = Math.max(0, 1 - age / 2.4); vx.lineWidth = K * 1.4; vx.strokeStyle = m.did ? PALETTE[8] : PALETTE[4]; vx.beginPath(); vx.arc(m.x * K, m.y * K, r * K, 0, 7); vx.stroke(); vx.globalAlpha = 1; }
}
const beakEl = $('beak'), desk = $('desk');
function pointer() { const b = world.bird.beak(), w = desk.clientWidth, h = desk.clientHeight, bw = beakEl.offsetWidth, bh = beakEl.offsetHeight, dip = world.bird.down; beakEl.style.transform = `translate(${(b.x / W) * w - bw * 0.984}px,${(b.y / H) * h - bh * 0.176}px) rotate(${(dip * 24).toFixed(1)}deg)`; $('coords').textContent = `x ${String(Math.round(b.x)).padStart(3)}  y ${String(Math.round(b.y)).padStart(3)}`; }

/* ---------------------------------------------------------------- the words around it */
const STEPS = ['Open the browser', 'Open the launch page', 'Pick the name field', 'P', 'I', 'G', 'E', 'O', 'N', 'Done', 'Open the pictures', 'Choose its picture', 'Press Launch', 'Sign'];
$('steps').append(...STEPS.map((s) => { const li = el('li'); li.append(el('span', '', s)); return li; }));
const steps = [...$('steps').children];
const link = (href, text) => { const a = el('a', '', text); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; };
const said = (e) => (e.kind === 'chain' ? (e.ok ? `Confirmed on ${world.desk.test ? 'the test chain' : 'Solana'}` : `The chain said no: ${e.why}`) : e.did || `Nothing. It hit ${e.on}`);
function words() {
  const ev = world.events;
  if (ev.length !== shown.events) {
    shown.events = ev.length;
    $('log').replaceChildren(...ev.slice(-9).reverse().map((e) => {
      const li = el('li', e.kind === 'peck' && !e.did ? 'miss' : ''), text = el('span', '', said(e)); li.append(el('time', '', clockOf(e.t)), text, el('code', '', e.kind === 'peck' ? `${Math.round(e.x)}, ${Math.round(e.y)}` : ''));
      if (e.kind === 'chain' && e.ok && mode === 'run') { text.append(' · ', link(`https://solscan.io/tx/${e.signature}`, 'transaction')); } return li;
    }));
    if (!ev.length) $('log').append(el('li', 'miss', 'No pecks yet'));
    const miss = ev.filter((e) => e.kind === 'peck' && !e.did).length, n = world.n;
    $('wasted').textContent = n ? `${n} peck${n === 1 ? '' : 's'}, ${miss} for nothing` : '';
    const total = mode === 'live' && launched ? before + n : n;
    $('n-count').textContent = num(total); $('n-count-label').textContent = mode === 'live' ? (launched ? 'Pecks since launch' : 'Pecks this sitting') : 'Pecks';
    const togo = left(world.desk), done = STEPS.length - Math.min(STEPS.length, togo); steps.forEach((li, i) => { li.className = i < done ? 'done' : i === done && !world.launched ? 'now' : ''; });
    $('now').textContent = !ev.length ? 'Looking at the screen' : world.waiting ? 'Signed. Waiting for the chain' : said(ev.at(-1));
  }
  $('clock').textContent = clockOf(world.t);
  const b = world.bird, doing = world.waiting ? 'Waiting' : { walk: b.hit ? 'Walking over' : 'Wandering', aim: 'Taking aim', strike: 'Pecking', rise: 'Pecking', look: 'Looking' }[b.mode], end = mode === 'run' && world.t >= tape.ticks;
  $('doing').textContent = end ? 'Run complete' : paused ? 'Paused' : doing; $('doing').className = end || paused ? '' : 'on';
  $('n-speed').textContent = b.speed.toFixed(0); $('n-beak').textContent = (21.8 * (1 - b.down)).toFixed(1);
}

/* ---------------------------------------------------------------- one frame */
let bird3d = null;
const dotsA = tower($('dots-a'), $('bars-a'), 64), dotsB = tower($('dots-b'), $('bars-b'), 48);
$('net-size').textContent = `${num(training.weights)} weights`;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.25, (now - last) / 1000); last = now;
  if (document.hidden) return;
  if (mode === 'live') {
    const l = liveNow(); if (l.n !== liveN) begin('live');
    const stop = performance.now() + 10; while (world.t < l.t && performance.now() < stop) world.tick();
    if (l.t - world.t > HZ) { $('doing').textContent = 'Catching up'; return; }
  } else if (!paused) { carry += dt * HZ; while (carry >= 1) { carry -= 1; if (world.t < tape.ticks) world.tick(); } }
  if (!document.querySelector('[data-page=desktop]').hidden) {
    const fresh = world.drawn !== shown.drawn; if (fresh) { shown.drawn = world.drawn; paint(); }
    screen(); pointer(); words(); bird3d?.draw(world, dt, fresh);
    if (world.thought !== shown.thought && world.thought) { shown.thought = world.thought; dotsA(world.thought.screen, world.thought.join); dotsB(world.thought.eye, world.thought.match); options($('options'), world, colours); }
    record($('record'), world, $('rate'));
  } else if (!launched) liveProof();
}

/* ---------------------------------------------------------------- proof */
const fact = (k, v) => { const d = el('div'), dd = el('dd'); d.append(el('dt', '', k), dd); dd.append(v); return d; };
const wasted = run.events.filter((e) => e.kind === 'peck' && !e.did).length;
document.querySelectorAll('[data-when]').forEach((n) => { n.hidden = n.dataset.when !== (launched ? 'launched' : 'live'); });
const line = (e, go) => {
  const li = el('li', e.sign ? 'sign' : e.kind === 'peck' && !e.did ? 'miss' : ''), cell = el('div'), b = el(go ? 'button' : 'span', '', said(e)); if (go) { b.type = 'button'; b.addEventListener('click', go); }
  cell.append(b); li.append(el('time', '', clockOf(e.t)), el('span', 'n', e.n ?? ''), cell, el('code', '', e.hash.slice(0, 10))); return [li, cell];
};
let listed = [-1, -1];
/** The proof page before a launch: the sitting that is on now, line by line as it happens. */
function liveProof() {
  const ev = world.events; if (listed[0] === liveN && listed[1] === ev.length) return;
  const add = listed[0] === liveN ? ev.slice(listed[1]) : ev; if (listed[0] !== liveN) { $('history').replaceChildren(); $('verdict').hidden = true; } listed = [liveN, ev.length];
  $('history').prepend(...add.map((e) => line(e)[0]).reverse());
  $('facts').replaceChildren(...[['Sitting', `Number ${num(liveN + 1)}, started ${new Date(liveFrom + liveN * SITTING * 1000).toUTCString()}`], ['Seed', world.seed], ['Pecks', `${world.n}, ${ev.filter((e) => e.kind === 'peck' && !e.did).length} for nothing`], ['Brain', brain.hash], ['Last line', world.hash]].map(([k, v]) => fact(k, v)));
}
/** Work this sitting out again from its seed, up to now. */
function checkLive() { const w = sitting(liveN), t = world.t, hash = world.hash; while (w.t < t) w.tick(); return w.hash === hash ? { ok: true, pecks: w.n, hash } : { ok: false, why: 'It came out different.' }; }
$('run-name').textContent = launched ? 'Launch record' : 'This sitting';
if (launched) $('facts').append(...[
  ['Result', 'Launched on Solana'], ['Started', new Date(run.startedAt).toUTCString()], ['Length', `${clockOf(run.ticks)}, ${run.pecks} pecks, ${wasted} for nothing`], ['Attempt', `Number ${run.attempt}`],
  ['Start block', `${run.block.hash}, slot ${num(run.block.slot)}`], ['Brain', run.brain], ['Last line', run.hash],
  ['Transaction', link(txUrl, run.tx?.signature)], ['Memo in it', run.tx?.memo], ['Coin', link(`https://pump.fun/coin/${run.mint}`, run.mint)], ['Its picture', `${run.picture.file}, SHA-256 ${run.picture.sha256}`],
].map(([k, v]) => fact(k, v)));
if (launched) $('history').append(...run.events.map((e) => {
  const [li, cell] = line(e, () => { begin('run', Math.max(0, e.t - 2 * HZ)); location.hash = '#computer'; });
  if (e.sign) { const t = link(txUrl, `Transaction ${run.tx.signature}`); t.className = 'tx'; cell.append(t); } return li;
}));
$('check').addEventListener('click', async () => {
  const v = $('verdict'); v.hidden = false; v.className = 'verdict'; v.textContent = 'Running it again from the seed…'; $('check').disabled = true; await new Promise((ok) => setTimeout(ok, 60));
  const at = performance.now(), r = launched ? verify(run, brain) : checkLive(); v.classList.toggle('bad', !r.ok);
  v.textContent = r.ok ? `It matches. Your browser worked out all ${r.pecks} pecks from the seed in ${((performance.now() - at) / 1000).toFixed(1)} s and ended on the same fingerprint, ${r.hash.slice(0, 16)}…` : `It does not match. ${r.why}`; $('check').disabled = false;
});
$('export').addEventListener('click', () => { const a = el('a'), what = launched ? run : { version: run.version, seed: world.seed, brain: brain.hash, ticks: world.t, events: world.events, hash: world.hash }; a.href = URL.createObjectURL(new Blob([JSON.stringify(what, null, 1)], { type: 'application/json' })); a.download = launched ? 'pigeon-launch.json' : `pigeon-sitting-${liveN + 1}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
$('how-train').textContent = `It started with random weights and pecked at random. Whenever a peck brought a launch one step closer, it got grain. Any other peck got nothing. B. F. Skinner called this shaping, and he used it on real pigeons. Practice started from thousands of half-finished screens, with 16 tries at each. Ours took ${num(training.pecks)} pecks and ${num(training.grain)} grains.`;
curve($('curve'), training); $('curve-note').textContent = `Pecks from an empty desktop to a launched coin, tested as it learned. A perfect launch takes 14. The finished pigeon takes ${training.final.median} on a typical try and ${training.final.worst} at worst, over ${training.final.tries} tries.`;

/* ---------------------------------------------------------------- its coins */
if (coins.length) {
  $('coins').hidden = false; $('coins-n').textContent = `${coins.length} so far`;
  $('coin-list').append(...[...coins].reverse().map((c) => {
    const li = el('li'), img = el('img'), b = el('button', 'action', 'Watch'), name = el('h3', '', `$${c.ticker}`), row = el('div', 'coin-links');
    img.src = `/coins/${c.ticker}.png`; img.alt = ''; img.width = 96; img.height = 96; img.loading = 'lazy'; b.type = 'button'; b.setAttribute('aria-label', `Watch it type ${c.ticker}`);
    b.addEventListener('click', async () => { b.disabled = true; try { tape = await (await fetch(`/coins/${c.ticker}.run.json`)).json(); begin('run'); $('computer').scrollIntoView(); } finally { b.disabled = false; } });
    row.append(b, link(`https://pump.fun/coin/${c.mint}`, 'Pump.fun'), link(`https://solscan.io/tx/${c.signature}`, 'Transaction')); const text = el('div'); text.append(name, el('p', '', `${c.pecks} pecks, attempt ${c.attempt}`), row); li.append(img, text); return li;
  }));
}

/* ---------------------------------------------------------------- pages, theme, links */
const NAMES = { desktop: 'desktop', computer: 'desktop', how: 'how', proof: 'proof' };
function page() {
  const h = location.hash.slice(1), name = NAMES[h] || 'desktop';
  document.querySelectorAll('[data-page]').forEach((s) => { s.hidden = s.dataset.page !== name; });
  document.querySelectorAll('.mast nav a').forEach((a) => (a.hash === `#${name}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  if (h === 'computer') $('computer').scrollIntoView(); else window.scrollTo(0, 0);
}
addEventListener('hashchange', page);
const themed = () => { const light = document.documentElement.dataset.theme === 'light'; $('theme').querySelector('use').setAttribute('href', light ? '#i-moon' : '#i-sun'); $('theme').setAttribute('aria-label', light ? 'Switch to the dark page' : 'Switch to the light page'); document.querySelector('meta[name=theme-color]').content = light ? '#f3f4ee' : '#04412f'; };
$('theme').addEventListener('click', () => { const r = document.documentElement; r.dataset.theme = r.dataset.theme === 'light' ? 'dark' : 'light'; try { localStorage.setItem('pigeon-theme', r.dataset.theme); } catch { /* private mode */ } themed(); });
$('pause').addEventListener('click', () => { if (world.t >= tape.ticks) begin('run'); else hold(!paused); });
$('again').addEventListener('click', () => begin('run'));
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => begin(b.dataset.mode)));
const ca = BRAND.ca || (launched ? run.mint : ''); if (ca) { const b = $('ca'); b.hidden = false; b.querySelector('b').textContent = short(ca); b.setAttribute('aria-label', `Copy the contract address ${ca}`); b.addEventListener('click', async () => { await navigator.clipboard.writeText(ca).catch(() => {}); const t = b.querySelector('span'); t.textContent = 'Copied'; setTimeout(() => { t.textContent = 'CA'; }, 1400); }); }
for (const id of ['source', 'source2']) if (BRAND.github) { $(id).hidden = false; $(id).href = BRAND.github; }
if (BRAND.x) { $('x').hidden = false; $('x').href = BRAND.x; }
if (launched) { const n = $('notice'); n.hidden = false; n.append('$PIGEON is live on Solana. ', run.mint, ' · ', link(`https://pump.fun/coin/${run.mint}`, 'Pump.fun'), ' · ', link(txUrl, 'Launch transaction')); }

page(); begin('live'); themed(); requestAnimationFrame(frame);
setTimeout(() => { // the feathers are built after the page is usable
  try { const bird = makePigeon(); bird3d = stage($('stage'), bird, small); bird3d.jump(); $('stage-note').hidden = true; }
  catch (e) { console.warn('No 3D here:', e.message); $('stage-note').textContent = 'This browser cannot draw the 3D view. Its computer still works.'; }
}, 30);
window.pigeon = { get world() { return world; }, run, verify: () => verify(run, brain) };
