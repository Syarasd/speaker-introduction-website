// The stress test in a real browser. usage: node stress-page.mjs [file.json] [width height] [quality]
// Without a graphics card the browser draws in software: frame rates then say nothing about a real device, but the
// page's own work per frame, triangles, draw calls, physics speed and memory do.
import { createRequire } from 'node:module'; import { pathToFileURL, fileURLToPath } from 'node:url'; import { writeFileSync } from 'node:fs';
const [out, w = 640, h = 400, quality = 'medium'] = process.argv.slice(2), pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT || '/opt/node22/lib/node_modules/playwright');
const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] }), p = await b.newPage({ viewport: { width: +w, height: +h } }); p.on('pageerror', (e) => console.log('error', e.message));
await p.goto(pathToFileURL(fileURLToPath(new URL(process.env.PAGE || '../index.html', import.meta.url))).href); await p.waitForFunction(() => window.__app?.snaps?.length > 0, null, { timeout: 90000 });
await p.evaluate(([q, lim]) => { __app.setQuality(q); __app.stress.limit = lim; document.getElementById('perfopen').click(); document.getElementById('stress').click(); }, [quality, +(process.env.LIMIT || 240) * 1000]);
await p.waitForFunction(() => __app.stress.last, null, { timeout: 600000, polling: 500 }); const r = await p.evaluate(() => __app.stress.last); console.log(await p.evaluate(() => document.getElementById('stressout').textContent)); if (out) writeFileSync(out, JSON.stringify(r)); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT, timeout: 90000 }); await b.close();
