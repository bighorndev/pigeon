// Makes the four pictures in the pigeon's computer: its own (the logo) and three photographs, 60 x 60, in the screen's
// own colours. Needs ffmpeg. Change one and the brain has to be trained again, because it knows them by their pixels.
//   node scripts/pictures.mjs
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { LIGHT } from '../core/desktop.js';
const ROOT = new URL('../brand/', import.meta.url);
const grey = (file, vf) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `${vf},scale=60:60:flags=area,format=gray`, '-f', 'rawvideo', '-'], { cwd: ROOT, maxBuffer: 1e8 }); if (r.status !== 0 || r.stdout.length !== 3600) throw new Error(`${file}: ${r.stderr}`); return r.stdout; };
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], TONES = [0, 4, 3, 2, 1]; // ink to paper
const photo = (file, vf) => Uint8Array.from(grey(file, vf), (g, i) => { const v = g / 255, t = (BAYER[((i / 60) % 4 | 0) * 4 + (i % 60) % 4] + 0.5) / 16; let k = 0; while (k < 4 && v > LIGHT[TONES[k + 1]]) k += 1; if (k < 4) { const a = LIGHT[TONES[k]], b = LIGHT[TONES[k + 1]]; if ((v - a) / (b - a) > t) k += 1; } return TONES[k]; });
const own = Uint8Array.from(grey('logo-source.png', 'crop=830:830:170:190'), (g) => (g > 190 ? 1 : g > 120 ? 10 : 5));
const list = [['me.png', own], ['bread.png', photo('photo-bread.jpg', 'crop=min(iw\\,ih):min(iw\\,ih),eq=contrast=1.25:brightness=0.05')], ['cat.png', photo('photo-cat.jpg', 'crop=min(iw\\,ih):min(iw\\,ih),eq=contrast=1.2')], ['statue.png', photo('photo-statue.jpg', 'crop=min(iw\\,ih):min(iw\\,ih):(iw-ow)/2:0,eq=contrast=1.2')]];
writeFileSync(new URL('../core/pictures.js', import.meta.url), `// Made by scripts/pictures.mjs: one character a pixel, 60 x 60, as indexes into the screen's colours.
const read = (s) => Uint8Array.from(s, (c) => parseInt(c, 16));
export const PICTURES = [
${list.map(([file, px]) => `  { file: '${file}', px: read('${Array.from(px, (v) => v.toString(16)).join('')}') },`).join('\n')}
];
`);
