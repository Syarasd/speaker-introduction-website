// Joins the rendered shots and the mix into the finished film. The shots are poured one after the other into the encoder, so it needs little memory.
//   node tools/join.mjs film            out/semakin-pelan.mp4, the good copy (H.264 1080p, --mb 95)
//   node tools/join.mjs page            film.webm (AV1 1080p) and film.mp4 (H.264 720p, for browsers without AV1)
//   options: --from 0 --to 211 (seconds, for a trial), --mb 30 (size of the mp4), --only webm|mp4, --crf 55 (AV1), --out name, --anyway (join although a shot is not whole)
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync, execFileSync } from 'node:child_process'; import { CUTS, END, FPS } from '../film/script.js';
const here = path.resolve(new URL('..', import.meta.url).pathname), a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
const kind = a[0] || 'film', from = +opt('from', 0), to = +opt('to', END), only = opt('only', ''), len = to - from, tmp = path.join(here, 'out'), first = (t) => Math.ceil(t * FPS - 1e-6);

// Every shot must be there, whole, before anything is joined.
let total = 0, bad = 0; const shots = CUTS.map(([id, st], i) => {
  const at = first(st), want = first(CUTS[i + 1]?.[1] ?? END) - at, file = path.join(here, 'out/shots', id + '.mp4'); if (!fs.existsSync(file)) { console.log('missing', id); bad++; return null; }
  const s = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-count_packets', '-show_entries', 'stream=nb_read_packets,color_space,width,height', '-of', 'json', file])).streams[0], n = +s.nb_read_packets; total += n;
  if (n !== want) { console.log(id, 'has', n, 'frames, should have', want); bad++; } return { id, at, file, n: want, matrix: s.color_space === 'bt709' ? 'bt709' : 'bt601' };
}).filter(Boolean); if (bad && !a.includes('--anyway')) process.exit(1); console.log(shots.length, 'shots,', total, 'frames,', (total / FPS).toFixed(2), 's');

// The festival is graded a little up, so that the crowd still reads on a small screen.
const GRADE = { takbiran: '0/0 0.11/0.12 0.28/0.37 0.58/0.70 1/1' }, q = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const light = (s) => (GRADE[s.id] ? `scale=in_color_matrix=${s.matrix}:in_range=tv:out_range=pc,format=gbrp16,curves=all='${GRADE[s.id]}',scale=out_color_matrix=bt709:out_range=tv` : `scale=in_color_matrix=${s.matrix}:in_range=tv:out_color_matrix=bt709:out_range=tv`);
const pour = (fmt, tail) => '( ' + shots.filter((s) => s.at < first(to) && s.at + s.n > first(from)).map((s) => `ffmpeg -v error -nostdin -threads 2 -i ${q(s.file)} -vf ${q(`trim=start_frame=${Math.max(0, first(from) - s.at)}:end_frame=${Math.min(s.n, first(to) - s.at)},setpts=PTS-STARTPTS,${light(s)},format=yuv444p10le${tail},format=${fmt}`)} -f rawvideo -`).join(' && ') + ' )';
const run = (fmt, size, tail, args, sound = true) => { const t = Date.now(), snd = sound ? ['-ss', from, '-t', len, '-i', path.join(here, 'out/sound.wav')] : [], r = spawnSync('bash', ['-c', `set -o pipefail; ${pour(fmt, tail)} | ffmpeg ${['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', fmt, '-s', size, '-r', FPS, '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-i', '-', ...snd, '-map', '0:v', ...(sound ? ['-map', '1:a'] : []), ...args].map(q).join(' ')}`], { stdio: ['ignore', 'inherit', 'inherit'], cwd: tmp }); if (r.status) process.exit(r.status ?? 1); return ((Date.now() - t) / 1000).toFixed(0) + ' s'; };
const tag = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'], meta = ['-metadata', 'title=Semakin Pelan', '-metadata:s:a:0', 'language=ind'];
const size = (f) => { const b = fs.statSync(f).size; return `${(b / 2 ** 20).toFixed(1)} MiB, ${(b * 8 / len / 1000).toFixed(0)} kbps`; }, rate = (mb, audio) => Math.floor(mb * 2 ** 20 * 8 / END / 1000 * 0.985 - audio) + 'k';
const h264 = (out, wh, tail, mb, audio, lim) => { const v = ['-c:v', 'libx264', '-preset', opt('preset', 'slower'), '-b:v', rate(mb, audio), '-profile:v', 'high', '-g', '240', '-x264-params', 'aq-mode=3', ...lim, ...tag], pass = (n) => ['-pass', n, '-passlogfile', 'pass'], s1 = run('yuv420p', wh, tail, [...v, ...pass(1), '-an', '-f', 'null', '-'], false); console.log(out, s1, run('yuv420p', wh, tail, [...v, ...pass(2), '-c:a', 'aac', '-b:a', audio + 'k', '-movflags', '+faststart', ...meta, out]), size(out)); };

if (kind === 'film') h264(path.resolve(here, opt('out', 'out/semakin-pelan.mp4')), '1920x1080', '', +opt('mb', 95), 224, ['-level', '4.1', '-refs', '4', '-maxrate', '16M', '-bufsize', '24M']);
else {
  const name = opt('out', 'film');
  if (only !== 'mp4') { const out = path.resolve(here, name + '.webm'); console.log(out, run('yuv420p10le', '1920x1080', '', ['-c:v', 'libsvtav1', '-preset', opt('preset', '4'), '-crf', opt('crf', '55'), '-g', '240', '-svtav1-params', opt('svt', 'tune=0:film-grain=6:film-grain-denoise=1'), ...tag, '-c:a', 'libopus', '-b:a', '112k', ...meta, out]), size(out)); }
  if (only !== 'webm') h264(path.resolve(here, name + '.mp4'), '1280x720', opt('soft', ',hqdn3d=1.2:0.8:3:2') + ',scale=1280:720:flags=lanczos', +opt('mb', 30), 128, ['-level', '3.1', '-refs', '5', '-maxrate', '5M', '-bufsize', '10M']);
}
