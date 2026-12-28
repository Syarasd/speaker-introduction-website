// Bundles everything into one self-contained index.html.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
const dev = process.argv.includes('--dev');
const common = { bundle: true, write: false, minify: !dev, target: 'es2022', logLevel: 'warning', loader: { '.webp': 'dataurl', '.bin': 'binary', '.woff2': 'dataurl' }, legalComments: 'none' };
const worker = (await build({ ...common, entryPoints: ['src/physics/worker.js'], format: 'iife' })).outputFiles[0].text;
const shaper = (await build({ ...common, entryPoints: ['src/view/shaper.js'], format: 'iife' })).outputFiles[0].text;
const plugin = { name: 'worker', setup(b) { b.onResolve({ filter: /^shape-source$/ }, () => ({ path: 's', namespace: 's' })); b.onLoad({ filter: /.*/, namespace: 's' }, () => ({ contents: shaper, loader: 'text' })); b.onResolve({ filter: /^worker-source$/ }, () => ({ path: 'w', namespace: 'w' })); b.onLoad({ filter: /.*/, namespace: 'w' }, () => ({ contents: worker, loader: 'text' })); } };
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

// The same page for a website: a small first page that shows at once and tells how much has arrived, the program beside it,
// packed for servers that send packed files, and the settings that common hosts need.
import { mkdirSync, rmSync, copyFileSync } from 'node:fs'; import { gzipSync, brotliCompressSync, constants } from 'node:zlib';
{
  rmSync('site', { recursive: true, force: true }); mkdirSync('site'); const stamp = [...app].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36), name = `app-${stamp}.js`;
  const start = `(async()=>{const bar=document.getElementById('loadbar'),text=document.getElementById('loadtext'),size=${Buffer.byteLength(app)};try{text.textContent='Loading';const r=await fetch(${JSON.stringify(name)});if(!r.ok)throw new Error('The server answered '+r.status);const rd=r.body.getReader(),parts=[];let n=0;for(;;){const{done,value}=await rd.read();if(done)break;parts.push(value);n+=value.length;bar.style.width=Math.min(40,40*n/size)+'%';}const s=document.createElement('script');s.src=URL.createObjectURL(new Blob(parts,{type:'text/javascript'}));document.body.append(s);}catch(e){text.textContent='The page could not be loaded. '+e.message;}})();`;
  const first = readFileSync('src/ui/template.html', 'utf8').replace('/*FONTS*/', () => fonts).replace('/*CSS*/', () => readFileSync('src/ui/style.css', 'utf8')).replace('/*APP*/', () => start); writeFileSync('site/index.html', first); writeFileSync(`site/${name}`, app); copyFileSync('bench.html', 'site/bench.html');
  for (const f of ['index.html', name, 'bench.html']) { const d = readFileSync(`site/${f}`); writeFileSync(`site/${f}.gz`, gzipSync(d, { level: 9 })); writeFileSync(`site/${f}.br`, brotliCompressSync(d, { params: { [constants.BROTLI_PARAM_QUALITY]: 9, [constants.BROTLI_PARAM_LGWIN]: 24 } })); }
  writeFileSync('site/_headers', `/*\n  Cross-Origin-Opener-Policy: same-origin\n  Cross-Origin-Embedder-Policy: require-corp\n  Cross-Origin-Resource-Policy: same-origin\n/app-*\n  Cache-Control: public, max-age=31536000, immutable\n`);
  writeFileSync('site/.htaccess', `Header always set Cross-Origin-Opener-Policy "same-origin"\nHeader always set Cross-Origin-Embedder-Policy "require-corp"\nHeader always set Cross-Origin-Resource-Policy "same-origin"\nAddOutputFilterByType DEFLATE text/html text/javascript application/javascript\n`);
  writeFileSync('site/vercel.json', JSON.stringify({ headers: [{ source: '/(.*)', headers: [{ key: 'Cross-Origin-Opener-Policy', value: 'same-origin' }, { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' }, { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' }] }] }, null, 2) + '\n');
  const kb = (f) => Math.round(readFileSync(`site/${f}`).length / 1024); console.log(`site/: first page ${kb('index.html')} KB (${kb('index.html.br')} packed), program ${(kb(name) / 1024).toFixed(1)} MB (${(kb(name + '.br') / 1024).toFixed(1)} MB packed)`);
}
