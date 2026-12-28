// Runs every headless check, four at a time, and prints the results in order.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('.', import.meta.url));
const SHAPES = { TALLL: '{"base":"1970","floors":14,"bays":4,"shape":"L","wing":2}', SMALL: '{"base":"1970","floors":6,"bays":5}', TALL: '{"base":"modern","floors":30,"bays":4,"bayWidth":7,"core":false}' };        // generated buildings for the rubble checks
const jobs = [['baseline', '1970', ''], ['baseline', 'modern', ''], ['twist', '', ''], ['rigid', '3000', ''], ['drawn', '', ''], ['floating', 'columns SMALL 18', ''], ['floating', 'stop SMALL 20', ''], ['floating', 'after SMALL 24', ''], ['floating', 'second SMALL 24', ''], ['floating', 'table SMALL 40', ''], ['floating', 'side SMALL 16', ''], ['floating', 'columns TALLL 18', ''], ['floating', 'columns modern 18', ''], ['field', '', ''], ['bench', '1970 column', ''], ['bench', 'modern column', ''], ['bench', '1970 joint', ''], ['bench', 'modern joint', ''], ...Array.from({ length: 12 }, (_, i) => ['buildings', String(i), '']),
  ['check', 'gravity', '1970'], ['check', 'gravity', 'modern'], ['check', 'period', '1970'], ['check', 'period', 'modern'], ['check', 'energy', '1970'], ['check', 'energy', 'modern'],
  ['check', 'timestep', '1970'], ['check', 'timestep', 'modern'], ['check', 'resonance', '1970'], ['check', 'resonance', 'modern'], ['check', 'compare', ''], ['handover', '', ''], ['popping', '1970', ''], ['popping', 'modern 8 8 soft 2 30 2', ''], ['pga', '', ''],
  ['rubble', '1970 7.4 12 soft 1 30 2', ''], ['rubble', 'modern 8.3 6 soft 3 90 7', ''], ['rubble', '1970 7.9 15 stiff 2 120 11', ''], ['rubble', 'SMALL 7.6 8 soft 2 40 5', ''], ['rubble', 'TALL 7.9 7 soft 2 60 3', ''], ['settle', '1970 7.4 12 soft 1 90 2 14', ''], ['settle', 'modern 8 8 soft 2 30 2 14', '']];
const only = process.argv[2]; if (only) for (let i = jobs.length - 1; i >= 0; i--) if (!only.split(',').some((k) => jobs[i].join(' ').includes(k))) jobs.splice(i, 1);
const out = []; let next = 0, bad = 0;
const one = () => new Promise((done) => { const i = next++; if (i >= jobs.length) return done(false); const [f, a, b] = jobs[i]; const p = spawn(process.execPath, [`${dir}${f}.mjs`, ...a.split(' ').map((q) => SHAPES[q] || q), b].filter(Boolean)); let s = ''; p.stdout.on('data', (d) => (s += d)); p.stderr.on('data', (d) => (s += d)); p.on('close', (c) => { out[i] = s.trim(); if (c) bad++; if (process.env.LIVE) console.error(`${c ? 'FAIL' : 'ok'} ${jobs[i].join(' ')}`); done(true); }); });
await Promise.all([0, 1, 2, 3].map(async () => { while (await one()); }));
console.log(out.join('\n')); console.log(bad ? `\n${bad} group(s) failed` : '\nAll checks passed'); process.exit(bad ? 1 : 0);
