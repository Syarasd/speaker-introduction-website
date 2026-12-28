// Bundles everything into one self-contained index.html.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const dev = process.argv.includes('--dev');
const common = { bundle: true, write: false, minify: !dev, target: 'es2022', logLevel: 'warning', loader: { '.webp': 'dataurl', '.bin': 'binary', '.woff2': 'dataurl' }, legalComments: 'none' };
const worker = (await build({ ...common, entryPoints: ['src/physics/worker.js'], format: 'iife' })).outputFiles[0].text;
const plugin = { name: 'worker', setup(b) { b.onResolve({ filter: /^worker-source$/ }, () => ({ path: 'w', namespace: 'w' })); b.onLoad({ filter: /.*/, namespace: 'w' }, () => ({ contents: worker, loader: 'text' })); } };
const app = (await build({ ...common, entryPoints: ['src/main.js'], format: 'iife', plugins: [plugin] })).outputFiles[0].text;
const font = (pkg, file, weight, name) => `@font-face{font-family:"${name}";font-weight:${weight};font-display:block;src:url(data:font/woff2;base64,${readFileSync(`node_modules/@fontsource/${pkg}/files/${file}`).toString('base64')}) format("woff2")}`;
const fonts = font('barlow', 'barlow-latin-500-normal.woff2', 500, 'Barlow') + font('barlow', 'barlow-latin-600-normal.woff2', 600, 'Barlow') + font('barlow-semi-condensed', 'barlow-semi-condensed-latin-500-normal.woff2', 500, 'Barlow Semi Condensed');
const safe = (s) => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
let html = readFileSync('src/ui/template.html', 'utf8');
html = html.replace('/*FONTS*/', () => fonts).replace('/*CSS*/', () => readFileSync('src/ui/style.css', 'utf8')).replace('/*APP*/', () => safe(app));
writeFileSync('index.html', html);
console.log(`index.html ${(html.length / 1e6).toFixed(2)} MB (worker ${(worker.length / 1e6).toFixed(2)} MB)`);

// The column test bench is a page of its own.
const bench = (await build({ ...common, entryPoints: ['src/bench/main.js'], format: 'iife' })).outputFiles[0].text;
const page = readFileSync('src/bench/template.html', 'utf8').replace('/*FONTS*/', () => fonts).replace('/*CSS*/', () => readFileSync('src/ui/style.css', 'utf8')).replace('/*APP*/', () => safe(bench));
writeFileSync('bench.html', page); console.log(`bench.html ${(page.length / 1e6).toFixed(2)} MB`);
