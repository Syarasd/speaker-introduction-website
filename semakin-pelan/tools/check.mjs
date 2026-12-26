// Draws some frames of every rendered shot again, in a fresh browser, and compares them with the file.
//   node tools/check.mjs [--shots a,b] [--n 5] [--pic out/check]
// A shot whose browser lost its picture half way looks fine at the start and is wrong at the end: this finds it.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { serve, browser } from './still.mjs'; import { CUTS, END, FPS } from '../film/script.js';
const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; }, here = path.resolve(new URL('..', import.meta.url).pathname), w = 1920, h = 1080, B = 8, bw = w / B, bh = h / B;
const want = opt('shots', '') ? opt('shots', '').split(',') : CUTS.map((c) => c[0]), n = +opt('n', 5), pic = opt('pic', ''), s = await serve(), T0 = Date.now(); let bad = 0; if (pic) fs.mkdirSync(path.resolve(here, pic), { recursive: true });
for (const id of want) {
  const i = CUTS.findIndex((c) => c[0] === id), from = Math.ceil(CUTS[i][1] * FPS - 1e-6), to = Math.ceil((CUTS[i + 1]?.[1] ?? END) * FPS - 1e-6), file = path.join(here, 'out/shots', id + '.mp4'); if (!fs.existsSync(file)) { console.log(id, 'missing'); bad++; continue; }
  const matrix = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=color_space', '-of', 'csv=p=0', file]).toString().trim() === 'bt709' && !a.includes('--old') ? 'bt709' : 'bt601';
  const at = Array.from({ length: n }, (_, k) => Math.round(from + (to - from - 1) * (k + 0.5 * (n === 1)) / Math.max(1, n - 1))), b = await browser(), out = [];
  try { const g = await b.newPage({ viewport: { width: 320, height: 180 } }); await g.goto(`http://127.0.0.1:${s.address().port}/semakin-pelan/film/render.html?w=${w}&h=${h}`); await g.waitForFunction(() => window.ready, null, { timeout: 60000 }); g.setDefaultTimeout(0);
    for (const f of at) {
      const mine = Buffer.from(await g.evaluate(async ([t, B]) => { await window.ready; return window.blocks(t, B); }, [f / FPS, B]), 'base64');
      const theirs = execFileSync('ffmpeg', ['-v', 'error', '-threads', '1', '-ss', ((f - from - 0.4) / FPS).toFixed(5), '-i', file, '-frames:v', '1', '-vf', `scale=${bw}:${bh}:flags=area:in_color_matrix=${matrix}:in_range=tv:out_range=pc,format=rgb24`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26 });
      let sum = 0, wrong = 0; for (let p = 0; p < bw * bh; p++) { const d = Math.max(Math.abs(mine[p * 3] - theirs[p * 3]), Math.abs(mine[p * 3 + 1] - theirs[p * 3 + 1]), Math.abs(mine[p * 3 + 2] - theirs[p * 3 + 2])); sum += d; if (d > 10) wrong++; }
      const m = sum / (bw * bh), share = wrong / (bw * bh) * 100; out.push(`${(f / FPS).toFixed(1)}s ${m.toFixed(1)}/${share.toFixed(1)}%`); if (share > 1.5) { bad++; out[out.length - 1] += ' <<'; }
      if (pic) { const both = Buffer.concat([mine, theirs]); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${bw}x${bh * 2}`, '-i', '-', path.resolve(here, pic, `${id}_${f - from}.png`)], { input: both }); }
    } } catch (x) { bad++; out.push('FAIL ' + String(x).slice(0, 300)); } await b.close(); console.log(((Date.now() - T0) / 1000).toFixed(0) + 's', id.padEnd(10), out.join('  '));
}
s.close(); console.log(bad ? bad + ' differences' : 'every shot matches its source'); process.exit(bad ? 1 : 0);
