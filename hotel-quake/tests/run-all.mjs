// Runs every headless check, four at a time, and prints the results in order.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('.', import.meta.url));
const jobs = [['baseline', '1970', ''], ['baseline', 'modern', ''], ['twist', '', ''], ['field', '', ''], ['bench', '1970 column', ''], ['bench', 'modern column', ''], ['bench', '1970 joint', ''], ['bench', 'modern joint', ''], ...Array.from({ length: 12 }, (_, i) => ['buildings', String(i), '']),
  ['check', 'gravity', '1970'], ['check', 'gravity', 'modern'], ['check', 'period', '1970'], ['check', 'period', 'modern'], ['check', 'energy', '1970'], ['check', 'energy', 'modern'],
  ['check', 'timestep', '1970'], ['check', 'timestep', 'modern'], ['check', 'resonance', '1970'], ['check', 'resonance', 'modern'], ['check', 'compare', ''], ['handover', '', ''], ['popping', '1970', ''], ['popping', 'modern 8 8 soft 2 30 2', ''], ['pga', '', ''],
  ['settle', '1970 7.4 12 soft 1 90 2 14', ''], ['settle', 'modern 8 8 soft 2 30 2 14', '']];
const only = process.argv[2]; if (only) for (let i = jobs.length - 1; i >= 0; i--) if (!only.split(',').some((k) => jobs[i].join(' ').includes(k))) jobs.splice(i, 1);
const out = []; let next = 0, bad = 0;
const one = () => new Promise((done) => { const i = next++; if (i >= jobs.length) return done(false); const [f, a, b] = jobs[i]; const p = spawn(process.execPath, [`${dir}${f}.mjs`, ...a.split(' '), b].filter(Boolean)); let s = ''; p.stdout.on('data', (d) => (s += d)); p.stderr.on('data', (d) => (s += d)); p.on('close', (c) => { out[i] = s.trim(); if (c) bad++; done(true); }); });
await Promise.all([0, 1, 2, 3].map(async () => { while (await one()); }));
console.log(out.join('\n')); console.log(bad ? `\n${bad} group(s) failed` : '\nAll checks passed'); process.exit(bad ? 1 : 0);
