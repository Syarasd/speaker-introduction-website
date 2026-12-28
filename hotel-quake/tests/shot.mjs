// Browser harness: opens index.html from disk, runs a list of steps, saves screenshots.
// usage: node shot.mjs outdir '<json steps>' [w h scale]
import { createRequire } from 'node:module'; import { pathToFileURL, fileURLToPath } from 'node:url'; import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url); let pw; for (const p of ['playwright', '/opt/node22/lib/node_modules/playwright', '/usr/lib/node_modules/playwright', '/usr/local/lib/node_modules/playwright']) { try { pw = require(p); break; } catch { /* next */ } }
const [dir, steps, w = 1440, h = 810, scale = 1] = process.argv.slice(2); mkdirSync(dir, { recursive: true });
const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), page = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +scale });
const log = []; page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') log.push(m.type() + ': ' + m.text().slice(0, 600)); }); page.on('pageerror', (e) => log.push('pageerror: ' + (e.stack || e.message).slice(0, 700)));
const T0 = Date.now(); await page.goto(pathToFileURL(fileURLToPath(new URL('../index.html', import.meta.url))).href);
const sim = () => page.evaluate(() => { const a = window.__app; return a?.snaps?.length ? a.snaps[a.snaps.length - 1].head[0] : -1; });
try {
  await page.waitForFunction(() => window.__app?.snaps?.length > 0, null, { timeout: 90000 }); console.log('ready', ((Date.now() - T0) / 1000).toFixed(1) + 's');
  for (const s of JSON.parse(steps)) {
    if (s.eval) { const r = await page.evaluate(s.eval); if (r !== undefined) console.log('eval:', JSON.stringify(r)); }
    if (s.click) await page.click(s.click); if (s.cam) await page.evaluate((c) => window.__app.setCamera(c), s.cam); if (s.wait) await page.waitForTimeout(s.wait);
    if (s.until !== undefined) { await page.evaluate(() => { const p = __app.pipe; p.keep ||= p.render; p.render = () => {}; }); const t = Date.now(); while ((await sim()) < s.until && Date.now() - t < 100000) await page.waitForTimeout(60); if (s.pause) await page.evaluate(() => __app.send('pause')); await page.evaluate(() => { __app.pipe.render = __app.pipe.keep; }); }
    if (s.pause) { await page.evaluate(() => { const a = window.__app; if (a.running) a.send('pause'); }); await page.waitForTimeout(300); await page.waitForFunction(() => { const a = window.__app; return !a.running && a.snaps[a.snaps.length - 1].head[0] - a.shown < 0.02; }, null, { timeout: 40000 }); }
    if (s.shot) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))); await page.screenshot({ path: `${dir}/${s.shot}.png`, timeout: 60000 }); console.log(s.shot, 't=' + (await sim()).toFixed(2), 'shown', (await page.evaluate(() => window.__app.shown)).toFixed(2), await page.evaluate(() => document.getElementById('status').textContent), ((Date.now() - T0) / 1000).toFixed(0) + 's'); }
  }
} catch (e) { console.log('FAILED', e.message.slice(0, 400)); }
console.log([...new Set(log)].slice(0, 12).join('\n')); await b.close();
