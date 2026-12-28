/* Makes the video file: node render.mjs [out.mp4]
   Needs only Node and ffmpeg. The same scripts the page uses draw
   every frame here, so the video and the page are identical. */
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
const here = fileURLToPath(new URL('.', import.meta.url)), out = process.argv[2] || here + 'arrow-to-the-heart.mp4', FPS = 60;
for (const f of ['engine', 'timeline', 'art', 'people', 'scenes', 'film', 'music']) vm.runInThisContext(readFileSync(here + f + '.js', 'utf8'), { filename: f + '.js' });
const get = s => vm.runInThisContext(s), wav = out + '.wav';
writeFileSync(wav, Buffer.from(get('toWav(renderSong())')));

/* captions as a separate file too */
const tc = s => new Date(Math.round(s * 1000)).toISOString().slice(11, 23).replace('.', ',');
writeFileSync(out.replace(/\.mp4$/, '') + '.srt', get('CAPTIONS').map((c, i) => `${i + 1}\n${tc(c[0] * get('BAR'))} --> ${tc(Math.min(c[1] * get('BAR'), get('LENGTH')))}\n${c[2]}\n${c[3]}\n`).join('\n'));

const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '320x180', '-r', FPS, '-i', '-', '-i', wav,
  '-vf', 'scale=1920:1080:flags=neighbor:out_color_matrix=bt709,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-tune', 'animation', '-crf', '20', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
  '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', get('LENGTH'), out], { stdio: ['pipe', 'inherit', 'inherit'] });
const draw = get('drawFilm'), N = Math.round(get('LENGTH') * FPS);
for (let i = 0; i < N; i++) {
  const f = new Uint32Array(320 * 180); draw(i / FPS, f);
  if (!ff.stdin.write(Buffer.from(f.buffer))) await once(ff.stdin, 'drain');
}
ff.stdin.end(); await once(ff, 'close'); rmSync(wav); console.log(N + ' frames -> ' + out);
