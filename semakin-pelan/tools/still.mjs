// Takes still pictures of a page of this project in a headless browser.
//   node still.mjs <page> <out-prefix> [--w 960] [--h 540] [--t 1,2.5] [--q "x=1&y=2"]
// The page sets window.ready (a promise) and window.shot(t) → canvas.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url); let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
export const ROOT = path.resolve(new URL('../..', import.meta.url).pathname);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.wav': 'audio/wav' };
export const serve = (extra = () => false) => new Promise((ok) => { const s = http.createServer((q, r) => { if (extra(q, r)) return; const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT)) return r.writeHead(403).end(); fs.readFile(f, (e, b) => { if (e) return r.writeHead(404).end('no ' + f); r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(b); }); }).listen(0, '127.0.0.1', () => ok(s)); });
export const browser = () => chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--js-flags=--expose-gc'] });

if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : a[i + 1]; };
  const [page, out] = a, w = +opt('w', 960), h = +opt('h', 540), ts = String(opt('t', '0')).split(',').map(Number), s = await serve(), b = await browser(), p = await b.newPage({ viewport: { width: w, height: h } }), T = Date.now(); let bad = 0;
  p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning' || m.text().startsWith('#')) console.log(m.type(), m.text().slice(0, 1800)); }); p.on('pageerror', (e) => { bad = 1; console.log('PAGE ERROR', String(e.stack).slice(0, 1500)); });
  await p.goto(`http://127.0.0.1:${s.address().port}/${page}?w=${w}&h=${h}&${opt('q', '')}`); await p.waitForFunction(() => window.ready, null, { timeout: 60000 }).catch(() => { bad = 1; console.log('page never set window.ready'); });
  if (!bad) { await p.evaluate(() => window.ready); const T1 = Date.now();
    for (const t of ts) { const t0 = Date.now(), d = await p.evaluate(async (t) => { const c = await window.shot(t); return c.toDataURL('image/png'); }, t); const f = ts.length > 1 ? `${out}_${t}.png` : `${out}.png`; fs.writeFileSync(f, Buffer.from(d.split(',')[1], 'base64')); console.log(f, Date.now() - t0 + 'ms'); }
    console.log('load', T1 - T, 'ms'); }
  await b.close(); s.close();
}
