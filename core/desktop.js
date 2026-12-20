// The pigeon's computer: a 360 x 240 pixel desktop it can peck. State in, pixels and zones out, no clock and no
// randomness, so the same pecks always give the same screen.
import { glyph, widthOf } from './font.js';
import { PICTURES } from './pictures.js';

export const W = 360, H = 240, NAME = 'PIGEON', OWN = 0; // OWN: the picture of the pigeon itself
/** The colours on the screen, and how bright each looks to the pigeon (0..1). */
export const PALETTE = ['#0c1a15', '#f7f6f0', '#d3dbd5', '#98a8a0', '#4b5e56', '#0b4a37', '#0f5642', '#ff8f4f', '#bd5420', '#2f9e74', '#cfe9dc', '#e8ebe3'];
export const LIGHT = PALETTE.map((h) => { const n = parseInt(h.slice(1), 16); return Math.round((0.3 * (n >> 16) + 0.55 * ((n >> 8) & 255) + 0.15 * (n & 255)) / 2.55) / 100; });
const [INK, PAPER, PALE, GREY, DARK, SKY, SKY2, EYE, RUST, GREEN, MINT, SHADE] = PALETTE.keys();
const ROWS = ['QWERTYUIOP', 'ASDFGHJKL<', 'ZXCVBNM'];
export const APPS = ['browser', 'wallet', 'notes', 'crumbs', 'bin'];
const TITLES = { browser: 'Browser', wallet: 'Wallet', notes: 'Notes', crumbs: 'Crumbs', bin: 'Bin' };
export const PAGES = [['launch', 'Launch a coin'], ['news', 'Bird news'], ['sky', 'Weather'], ['bread', 'Bread near me']];

export const fresh = (more = {}) => ({ app: null, page: 'home', typing: false, name: '', ticker: '', picture: -1, picker: false, box: null, coin: null, notes: '', crumbs: 0x3fffffff, test: true, ...more });

/** How many perfect pecks are left until the coin is launched. Training pays grain when this goes down. */
export function left(s) {
  if (s.coin) return 0;
  const form = (v) => {
    let n = 2; // Launch, Approve
    if (v.name !== NAME || v.ticker !== NAME) {
      let p = 0; while (p < v.name.length && v.name[p] === NAME[p]) p += 1;
      n += (v.typing ? 0 : 1) + (v.name.length - p) + (NAME.length - p) + 1;
    }
    if (v.picture !== OWN) n += v.picker ? 1 : 2; else if (v.picker) n += 1;
    return n;
  };
  const right = s.name === NAME && s.ticker === NAME && s.picture === OWN;
  if (s.box?.kind === 'error') return 1 + left({ ...s, box: null });
  if (s.box?.kind === 'sign') return right ? 1 : 1 + left({ ...s, box: null });
  if (s.box?.kind === 'sending') return 0;
  const way = s.page === 'launch' ? 0 : s.page === 'home' ? 1 : 2;
  return form(s) + way + (s.app === 'browser' ? 0 : 1);
}

/* ---------------------------------------------------------------- drawing: pixels, the shapes an eye can pick out, and the zones that do something */
export class Screen {
  constructor() { this.px = new Uint8Array(W * H); this.shapes = []; this.zones = []; }
  rect(x, y, w, h, c) {
    const x0 = Math.max(0, x), x1 = Math.min(W, x + w), y1 = Math.min(H, y + h);
    for (let j = Math.max(0, y); j < y1; j += 1) this.px.fill(c, j * W + x0, j * W + x1);
  }
  frame(x, y, w, h, c) { this.rect(x, y, w, 1, c); this.rect(x, y + h - 1, w, 1, c); this.rect(x, y, 1, h, c); this.rect(x + w - 1, y, 1, h, c); }
  /** Something that stands out from what is behind it. Being a shape says nothing about whether pecking it works. */
  shape(x, y, w, h, label) { this.shapes.push({ x: x + w / 2, y: y + h / 2, w, h, label }); }
  zone(x, y, w, h, act, label) { this.zones.push({ x, y, w, h, act, label }); }
  text(str, x, y, c = INK, scale = 1, seen = true) {
    let at = x;
    for (const ch of str) {
      const g = glyph(ch);
      for (let i = 0; i < g.length; i += 1) for (let j = 0; j < 8; j += 1) if ((g[i] >> j) & 1) this.rect(at + i * scale, y + j * scale, scale, scale, c);
      at += (g.length + 1) * scale;
    }
    if (seen && str.length > 1) this.shape(x, y, widthOf(str, scale), 7 * scale, `the words "${str}"`);
  }
  centre(str, x, y, w, c, scale = 1, seen = false) { this.text(str, x + ((w - widthOf(str, scale)) >> 1), y, c, scale, seen); }
  /** An opaque panel hides the shapes beneath it; its own zone covers the ones that were there. */
  panel(x, y, w, h, c = PAPER) {
    this.shapes = this.shapes.filter((s) => s.x < x || s.x > x + w || s.y < y || s.y > y + h);
    this.rect(x + 2, y + 2, w, h, INK); this.rect(x, y, w, h, c); this.frame(x, y, w, h, INK);
    this.zone(x, y, w, h, null, 'an empty part of the window');
  }
  button(str, x, y, w, h, act, { fill = PAPER, ink = INK, scale = 1, label = `the ${str} button` } = {}) {
    this.rect(x + 1, y + 1, w, h, INK); this.rect(x, y, w, h, fill); this.frame(x, y, w, h, INK);
    this.centre(str, x, y + ((h - 7 * scale) >> 1), w, ink, scale);
    this.shape(x, y, w, h, label); this.zone(x, y, w, h, act, label);
  }
  picture(n, x, y, size) {
    const p = PICTURES[n].px;
    for (let j = 0; j < size; j += 1) for (let i = 0; i < size; i += 1) this.px[(y + j) * W + x + i] = p[Math.floor(j * 60 / size) * 60 + Math.floor(i * 60 / size)];
    this.frame(x - 1, y - 1, size + 2, size + 2, INK);
  }
}

function icon(s, app, x, y) {
  const r = (a, b, w, h, c) => s.rect(x + a, y + b, w, h, c);
  if (app === 'browser') { r(1, 2, 26, 20, PAPER); r(1, 2, 26, 5, EYE); r(3, 4, 2, 1, INK); r(6, 4, 2, 1, INK); r(5, 11, 18, 2, GREY); r(5, 15, 12, 2, GREY); s.frame(x + 1, y + 2, 26, 20, INK); }
  if (app === 'wallet') { r(1, 4, 26, 18, GREEN); r(17, 10, 10, 7, PAPER); r(20, 12, 3, 3, INK); r(3, 7, 22, 1, INK); s.frame(x + 1, y + 4, 26, 18, INK); }
  if (app === 'notes') { r(4, 1, 20, 22, SHADE); for (let i = 0; i < 4; i += 1) r(7, 6 + i * 4, i === 3 ? 8 : 14, 1, DARK); s.frame(x + 4, y + 1, 20, 22, INK); }
  if (app === 'crumbs') { r(3, 12, 22, 9, SHADE); s.frame(x + 3, y + 12, 22, 9, INK); for (const [a, b] of [[6, 6], [12, 3], [17, 8], [22, 5], [10, 9]]) r(a, b, 3, 2, EYE); }
  if (app === 'bin') { r(6, 6, 16, 16, PALE); r(4, 4, 20, 2, INK); r(11, 2, 6, 2, INK); for (const a of [10, 14, 18]) r(a, 9, 1, 10, DARK); s.frame(x + 6, y + 6, 16, 16, INK); }
}

/** The wallpaper: dusk over the loft, in two greens. */
const WALL = new Uint8Array(W * H);
for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) WALL[y * W + x] = ((x * 7 + y * 13) % 16) * H < y * 14 && ((x + y) & 1) === 0 ? SKY2 : SKY;

/** Draw a state. Returns the screen with its pixels, shapes and zones. */
export function draw(s, scr = new Screen()) {
  scr.shapes = []; scr.zones = [];
  scr.px.set(WALL);
  scr.zone(0, 0, W, H, null, 'the wallpaper');
  scr.rect(0, 0, W, 12, PAPER); scr.rect(0, 12, W, 1, INK);
  const note = s.coin ? `$${s.any ? s.ticker : NAME} launched` : s.test ? 'test chain' : 'Solana';
  scr.text('Loft', 6, 3, INK, 1); scr.text(note, W - 6 - widthOf(note), 3, DARK);
  APPS.forEach((app, i) => {
    const y = 18 + i * 44;
    icon(scr, app, 12, y);
    scr.centre(TITLES[app], 2, y + 26, 48, PAPER, 1);
    scr.shape(12, y, 28, 24, `the ${TITLES[app]} icon`); scr.zone(4, y - 2, 44, 38, ['open', app], `the ${TITLES[app]} icon`);
  });
  if (s.app) {
    scr.panel(54, 18, 300, 218);
    scr.rect(55, 19, 298, 14, PALE); scr.rect(55, 33, 298, 1, INK);
    scr.text(TITLES[s.app], 60, 22, INK);
    scr.button('x', 334, 19, 19, 14, ['close'], { label: 'the close button' });
    ({ browser, wallet, notes, crumbs, bin })[s.app](scr, s);
  }
  if (s.picker) {
    scr.panel(62, 52, 284, 134);
    scr.text('Choose a picture', 70, 62, INK);
    PICTURES.forEach((p, i) => {
      const x = 72 + i * 68;
      scr.picture(i, x, 80, 60); scr.centre(p.file, x - 4, 144, 68, DARK, 1);
      scr.shape(x, 80, 60, 60, `the picture ${p.file}`); scr.zone(x - 2, 78, 64, 74, ['pick', i], `the picture ${p.file}`);
    });
    scr.button('Cancel', 272, 160, 66, 20, ['unpick']);
  }
  if (s.box) {
    const stop = s.box.kind === 'error';
    scr.panel(84, 72, 240, 106);
    scr.rect(85, 73, 238, 14, stop ? EYE : MINT); scr.rect(85, 87, 238, 1, INK);
    scr.text(stop ? 'Stopped' : 'Wallet', 91, 76, INK);
    if (s.box.kind === 'sign') {
      scr.text(s.test ? 'Test chain. No real SOL.' : 'This uses real SOL.', 94, 96, DARK); scr.text(`Create $${s.ticker}`, 94, 114, INK, 2);
      scr.picture(Math.max(0, s.picture), 284, 94, 34); scr.shape(283, 93, 36, 36, 'the picture in the wallet');
      scr.button('Reject', 94, 138, 100, 32, ['reject']);
      scr.button('Approve', 218, 138, 100, 32, ['approve'], { fill: GREEN, ink: PAPER });
    } else if (s.box.kind === 'sending') { scr.text('Signed.', 94, 98, INK, 2); scr.text('Waiting for the chain to confirm', 94, 122, DARK); }
    else { s.box.lines.forEach((l, i) => scr.text(l, 94, 98 + i * 12, INK)); scr.button('OK', 164, 140, 80, 28, ['ok']); }
  }
  return scr;
}

function keyboard(scr) {
  ROWS.forEach((row, j) => [...row].forEach((ch, i) => {
    const x = 60 + i * 29, y = 144 + j * 30, back = ch === '<', label = back ? 'the backspace key' : `the ${ch} key`;
    scr.rect(x + 1, y + 1, 27, 28, INK); scr.rect(x, y, 27, 28, back ? PALE : PAPER); scr.frame(x, y, 27, 28, INK);
    if (back) { scr.rect(x + 8, y + 13, 12, 3, INK); for (let k = 0; k < 5; k += 1) scr.rect(x + 8 + k, y + 14 - k, 1, 1 + 2 * k, INK); } else scr.centre(ch, x, y + 7, 27, INK, 2);
    scr.shape(x, y, 27, 28, label); scr.zone(x, y, 28, 29, back ? ['back'] : ['key', ch], label);
  }));
  scr.button('Done', 264, 204, 85, 28, ['done'], { fill: PALE, scale: 2, label: 'the Done key' });
}
function field(scr, str, x, y, w, on) {
  scr.rect(x, y, w, 22, PAPER); scr.frame(x, y, w, 22, on ? EYE : INK); if (on) scr.frame(x + 1, y + 1, w - 2, 20, EYE);
  scr.text(str, x + 6, y + 4, INK, 2, false);
  if (on) scr.rect(x + 7 + widthOf(str, 2) + (str ? 2 : 0), y + 4, 2, 14, EYE);
}
const STORIES = {
  news: ['Bird news', ['Bread prices hold steady', 'Statue reopens to the public', 'Park bench: what next?']],
  sky: ['Weather', ['Grey', 'Then grey', 'Wind from the west']],
  bread: ['Bread near me', ['Bakery, 40 m, closed', 'Bench, 12 m, some crust', 'Bin, 3 m, unknown']],
};
function tile(scr, i, x, y) {
  const r = (a, b, w, h, c) => scr.rect(x + a, y + b, w, h, c), f = (a, b, w, h) => scr.frame(x + a, y + b, w, h, INK);
  if (i === 0) { r(56, 14, 26, 26, PAPER); f(56, 14, 26, 26); r(67, 19, 4, 16, INK); r(61, 25, 16, 4, INK); }
  if (i === 1) { r(50, 14, 38, 26, SHADE); f(50, 14, 38, 26); r(54, 18, 30, 3, INK); for (let k = 0; k < 4; k += 1) r(54, 24 + k * 4, 13 + (k % 2) * 4, 1, DARK); r(74, 24, 10, 12, GREY); }
  if (i === 2) { r(56, 22, 28, 14, PALE); r(62, 16, 14, 8, PALE); for (let k = 0; k < 4; k += 1) r(58 + k * 7, 38, 2, 5, DARK); }
  if (i === 3) { r(52, 20, 34, 18, RUST); r(55, 17, 28, 5, EYE); for (const a of [60, 68, 76]) r(a, 22, 2, 8, SHADE); f(52, 20, 34, 18); }
}
function browser(scr, s) {
  scr.rect(55, 34, 298, 15, SHADE); scr.rect(55, 49, 298, 1, INK);
  scr.text(`loft://${s.page}`, 96, 38, DARK);
  if (s.page !== 'home') scr.button('Home', 57, 35, 34, 13, ['home'], { label: 'the Home button' });
  else PAGES.forEach(([page, title], i) => {
    const x = 62 + (i % 2) * 146, y = 58 + (i >> 1) * 88;
    scr.rect(x + 1, y + 1, 138, 80, INK); scr.rect(x, y, 138, 80, i ? PAPER : EYE); scr.frame(x, y, 138, 80, INK);
    tile(scr, i, x, y); scr.centre(title, x, y + 56, 138, INK, 1);
    scr.shape(x, y, 138, 80, `the ${title} tile`); scr.zone(x, y, 138, 80, ['go', page], `the ${title} tile`);
  });
  const story = STORIES[s.page];
  if (story) { scr.text(story[0], 66, 60, INK, 2); story[1].forEach((l, i) => { scr.rect(66, 86 + i * 30, 276, 1, PALE); scr.text(l, 66, 96 + i * 30, DARK); }); }
  if (s.page !== 'launch') return;
  if (s.coin) {
    scr.picture(Math.max(0, s.picture), 66, 62, 60); scr.shape(66, 62, 60, 60, 'its own picture');
    scr.text(`$${s.any ? s.ticker : NAME}`, 138, 64, INK, 2); scr.text(s.test ? 'is on the test chain' : 'is live on Solana', 138, 86, DARK); scr.text(s.coin.slice(0, 22), 138, 100, DARK);
    scr.rect(66, 136, 276, 1, PALE); scr.text('One pigeon, one coin.', 66, 146, DARK); scr.button('Close', 66, 166, 100, 28, ['close'], { label: 'the Close button' });
    return;
  }
  scr.text('Name', 62, 55, DARK); field(scr, s.name, 62, 66, 152, s.typing);
  scr.shape(62, 66, 152, 22, 'the name field'); scr.zone(62, 54, 152, 34, ['type'], 'the name field');
  scr.text('Ticker', 226, 55, DARK); if (s.ticker) scr.text(`$${s.ticker}`, 226, 70, INK, 2);
  scr.button('Choose picture', 62, 98, 100, 32, ['picker']);
  if (s.picture >= 0) scr.picture(s.picture, 171, 97, 34); else { scr.rect(170, 96, 36, 36, PALE); scr.frame(170, 96, 36, 36, GREY); }
  scr.shape(170, 96, 36, 36, 'the picture on the form');
  scr.button('LAUNCH', 222, 96, 124, 36, ['launch'], { fill: EYE, scale: 2, label: 'the Launch button' });
  if (s.typing) keyboard(scr); else { scr.rect(62, 150, 284, 1, PALE); scr.text('A coin needs a name and a picture.', 62, 160, GREY); }
}
function wallet(scr, s) {
  scr.text('Wallet', 66, 46, INK, 2); scr.text(s.coin ? 'Locked. It has signed its one coin.' : s.any ? `Signs one coin, paired with ${NAME}.` : 'Signs one thing: the coin PIGEON.', 66, 70, DARK);
  scr.text('Nothing can be sent from here.', 66, 84, DARK); scr.rect(66, 104, 276, 1, PALE); scr.text(s.test ? 'Network: test chain' : 'Network: Solana', 66, 114, DARK);
}
function notes(scr, s) {
  for (let i = 0; i < 4; i += 1) { scr.rect(62, 60 + i * 22, 284, 1, PALE); scr.text(s.notes.slice(i * 22, i * 22 + 22), 64, 43 + i * 22, INK, 2, false); }
  scr.shape(62, 40, 284, 88, 'the page in Notes'); keyboard(scr);
}
export const crumb = (i) => [78 + (i % 6) * 50 + ((i * 37) % 19) - 9, 58 + Math.floor(i / 6) * 36 + ((i * 53) % 15) - 7];
function crumbs(scr, s) {
  for (let i = 0; i < 30; i += 1) if ((s.crumbs >> i) & 1) {
    const [x, y] = crumb(i);
    scr.rect(x - 4, y - 3, 8, 6, RUST); scr.rect(x - 4, y - 3, 7, 4, EYE); scr.rect(x - 2, y - 4, 3, 1, EYE);
    scr.shape(x - 7, y - 6, 14, 12, 'a crumb'); scr.zone(x - 9, y - 8, 18, 16, ['eat', i], 'a crumb');
  }
  if (!s.crumbs) scr.text('No crumbs left', 66, 48, DARK);
}
function bin(scr) { scr.text('Empty', 66, 46, INK, 2); scr.text('Nothing in here. It checked.', 66, 70, DARK); }

/** One peck at a point. Returns the next state, what was under the beak and what happened (did: null means nothing). */
export function peck(s, scr, x, y) {
  let z = null;
  for (let i = scr.zones.length - 1; i >= 0 && !z; i -= 1) { const q = scr.zones[i]; if (x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h) z = q; }
  const on = z ? z.label : 'past the edge of the screen', no = { s, on, did: null };
  if (!z?.act) return no;
  const [act, v] = z.act, go = (more, did) => ({ s: { ...s, ...more }, on, did });
  const say = (...lines) => ({ box: { kind: 'error', lines }, typing: false });
  if (s.box && !['approve', 'reject', 'ok'].includes(act)) return no; // a dialog holds everything else
  if (s.picker && !['pick', 'unpick'].includes(act)) return no;
  switch (act) {
    case 'open': return s.app === v ? no : go({ app: v, typing: false, ...(v === 'crumbs' && !s.crumbs ? { crumbs: 0x3fffffff } : {}) }, `Opened ${TITLES[v]}`);
    case 'close': return go({ app: null, typing: false }, `Closed ${TITLES[s.app]}`);
    case 'home': return go({ page: 'home', typing: false }, 'Went back to the start page');
    case 'go': return go({ page: v }, `Opened ${PAGES.find((p) => p[0] === v)[1]}`);
    case 'type': return s.typing ? no : go({ typing: true }, 'Put the cursor in the name field');
    case 'key':
      if (s.app === 'notes') return go({ notes: (s.notes.length >= 88 ? '' : s.notes) + v }, `Typed ${v}`);
      return s.name.length >= 10 ? no : go({ name: s.name + v, ticker: '' }, `Typed ${v}`);
    case 'back':
      if (s.app === 'notes') return s.notes ? go({ notes: s.notes.slice(0, -1) }, 'Rubbed out a letter') : no;
      return s.name ? go({ name: s.name.slice(0, -1), ticker: '' }, `Rubbed out ${s.name.slice(-1)}`) : no;
    case 'done':
      if (s.app === 'notes') return s.notes ? go({ notes: '' }, 'Cleared the note') : no;
      return s.name ? go({ typing: false, ticker: s.name }, `Set the name to ${s.name}`) : go({ typing: false }, 'Closed the keyboard');
    case 'picker': return go({ picker: true, typing: false }, 'Opened the pictures');
    case 'pick': return go({ picker: false, picture: v }, `Chose ${PICTURES[v].file}`);
    case 'unpick': return go({ picker: false }, 'Closed the pictures');
    case 'launch':
      if (!s.ticker) return go(say('The coin has no name yet.'), 'Launch refused: no name');
      if (s.picture < 0) return go(say('The coin has no picture yet.'), 'Launch refused: no picture');
      return go({ box: { kind: 'sign' }, typing: false }, 'Pressed Launch. The wallet opened');
    case 'reject': return go({ box: null }, 'Rejected the transaction');
    case 'approve': // the wallet's own rule, not the page's: one coin, this name, this picture
      if (s.any && s.ticker.length > 1 && s.picture >= 0) return { ...go({ box: { kind: 'sending' } }, `Approved $${s.ticker}`), sign: true }; // the second wallet: any name it can peck, any picture
      if (s.ticker !== NAME) return go(say('The wallet will not sign that.', `It only signs for ${NAME}.`), `Wallet refused the name ${s.ticker}`);
      if (s.picture !== OWN) return go(say('The wallet will not sign that.', 'The picture is not a pigeon.'), `Wallet refused ${PICTURES[s.picture].file}`);
      return { ...go({ box: { kind: 'sending' } }, 'Approved the transaction'), sign: true };
    case 'ok': return go({ box: null }, 'Closed the message');
    case 'eat': return go({ crumbs: s.crumbs & ~(1 << v) }, 'Ate a crumb');
    default: return no;
  }
}
/** What the outside world says back after a signature. */
export const answered = (s, r) => (r.ok
  ? { ...s, box: null, app: 'browser', page: 'launch', coin: r.mint }
  : { ...s, box: { kind: 'error', lines: ['The launch did not go through.', String(r.why || 'The chain refused it.').slice(0, 40)] } });
