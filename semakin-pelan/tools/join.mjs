// Joins the rendered shots and the mix into the finished film.
//   node tools/join.mjs film            out/semakin-pelan.mp4, the good copy
//   node tools/join.mjs page            film.webm and film.mp4, small enough for a web page
//   options: --from 0 --to 211 (seconds, for a trial), --mb 30 (size of a page copy), --only webm|mp4, --out name
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync, execFileSync } from 'node:child_process'; import { CUTS, END, FPS } from '../film/script.js';
const here = path.resolve(new URL('..', import.meta.url).pathname), a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
const kind = a[0] || 'film', from = +opt('from', 0), to = +opt('to', END), only = opt('only', ''), len = to - from, tmp = path.join(here, 'out');

// Every shot must be there, whole, before anything is joined.
let total = 0, bad = 0; const shots = CUTS.map(([id, st], i) => {
  const want = Math.ceil((CUTS[i + 1]?.[1] ?? END) * FPS - 1e-6) - Math.ceil(st * FPS - 1e-6), file = path.join(here, 'out/shots', id + '.mp4'); if (!fs.existsSync(file)) { console.log('missing', id); bad++; return null; }
  const s = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-count_packets', '-show_entries', 'stream=nb_read_packets,color_space,width,height', '-of', 'json', file])).streams[0], n = +s.nb_read_packets; total += n;
  if (n !== want) { console.log(id, 'has', n, 'frames, should have', want); bad++; } return { id, st, file, n, matrix: s.color_space === 'bt709' ? 'bt709' : 'bt601' };
}); if (bad && !a.includes('--anyway')) process.exit(1); console.log(shots.length, 'shots,', total, 'frames,', (total / FPS).toFixed(2), 's');

const use = shots.filter((s) => s && s.st < to && s.st + s.n / FPS > from), t0 = Math.ceil(use[0].st * FPS - 1e-6) / FPS;
// The festival is graded a little up, so that the crowd still reads on a small screen.
const GRADE = { takbiran: '0/0 0.11/0.12 0.28/0.37 0.58/0.70 1/1' }, light = (s) => (GRADE[s.id] ? `scale=in_color_matrix=${s.matrix}:in_range=tv:out_range=pc,format=gbrp16,curves=all='${GRADE[s.id]}',scale=out_color_matrix=bt709:out_range=tv` : `scale=in_color_matrix=${s.matrix}:in_range=tv:out_color_matrix=bt709:out_range=tv`);
const graph = (tail) => use.map((s, i) => `[${i}:v]${light(s)},format=yuv444p,setsar=1[v${i}]`).join(';') + ';' + use.map((s, i) => `[v${i}]`).join('') + `concat=n=${use.length}:v=1:a=0,trim=start=${(from - t0).toFixed(5)}:duration=${len},setpts=PTS-STARTPTS${tail}[v]`;
const pic = (tail) => [...use.flatMap((s) => ['-i', s.file]), '-ss', String(from), '-t', String(len), '-i', path.join(here, 'out/sound.wav'), '-filter_complex', graph(tail), '-map', '[v]'], tag = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'], snd = ['-map', `${use.length}:a`];
const run = (args) => { const t = Date.now(), r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit', cwd: tmp }); if (r.status) process.exit(r.status ?? 1); return ((Date.now() - t) / 1000).toFixed(0) + ' s'; }, size = (f) => (fs.statSync(f).size / 2 ** 20).toFixed(1) + ' MiB';
const meta = ['-metadata', 'title=Semakin Pelan', '-metadata:s:a:0', 'language=ind'];

if (kind === 'film') { const out = path.resolve(here, opt('out', 'out/semakin-pelan.mp4')); console.log(out, run([...pic(',format=yuv420p'), ...snd, '-c:v', 'libx264', '-preset', opt('preset', 'slow'), '-crf', opt('crf', '18'), '-tune', 'grain', ...tag, '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', ...meta, out]), size(out)); }
else {
  const mb = +opt('mb', 30), rate = (audio) => Math.floor(mb * 2 ** 20 * 8 / END / 1000 * 0.985 - audio);
  if (only !== 'mp4') { const out = path.resolve(here, opt('out', 'film') + '.webm'); console.log(out, run([...pic(',format=yuv420p10le'), ...snd, '-c:v', 'libsvtav1', '-preset', opt('preset', '4'), '-b:v', rate(112) + 'k', '-g', '240', '-svtav1-params', opt('svt', 'tune=0:film-grain=6:film-grain-denoise=1:rc=1'), ...tag, '-c:a', 'libopus', '-b:a', '112k', ...meta, out]), size(out)); }
  if (only !== 'webm') { const out = path.resolve(here, opt('out', 'film') + '.mp4'), v = ['-c:v', 'libx264', '-preset', 'slower', '-b:v', rate(128) + 'k', '-profile:v', 'high', '-g', '240', ...tag], soft = opt('soft', ',hqdn3d=1.2:0.8:3:2') + ',format=yuv420p'; const s1 = run([...pic(soft), ...v, '-pass', '1', '-passlogfile', 'pass', '-an', '-f', 'null', '-']); console.log(out, s1, run([...pic(soft), ...snd, ...v, '-pass', '2', '-passlogfile', 'pass', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', ...meta, out]), size(out)); }
}
