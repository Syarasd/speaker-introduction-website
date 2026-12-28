// More processor cores for the rubble solver. Needs memory that several threads share: browsers allow that only on a site
// that sends two extra headers (see docs/upload.md). Without it everything runs on one core, with the same results.
import wasmB64 from './rigid-crew-wasm.js';
const HELPER = 'const go=({m,mem,top})=>{const i=new WebAssembly.Instance(m,{env:{memory:mem}}).exports;i.__stack_pointer.value=top;i.help();};', node = typeof process !== 'undefined' && !!process.versions?.node, THREADS = ['node', 'worker_threads'].join(':');
import { simd } from './simd.js';
export const canShare = () => simd && typeof SharedArrayBuffer !== 'undefined' && (node || globalThis.crossOriginIsolated === true);
let ready = null;
/** Starts n - 1 helpers. The next simulation that is made uses them. */
export async function hire(n) {
  if (n < 2 || ready || !canShare()) return ready; const bytes = node ? Buffer.from(wasmB64, 'base64') : Uint8Array.from(atob(wasmB64), (c) => c.charCodeAt(0)), module = new WebAssembly.Module(bytes), memory = new WebAssembly.Memory({ initial: 512, maximum: 16384, shared: true }), x = new WebAssembly.Instance(module, { env: { memory } }).exports, make = node ? ((T) => (d) => new T.Worker(`${HELPER}go(require('node:worker_threads').workerData)`, { eval: true, workerData: d }).unref())(await import(THREADS)) : ((url) => (d) => { const w = new Worker(url); w.postMessage(d); return w; })(URL.createObjectURL(new Blob([`${HELPER}onmessage=(e)=>go(e.data)`], { type: 'text/javascript' })));
  // everything of fixed size first: the building solver starts behind it, and starts there again for every new building
  x.init(0, 0, 10, 10, 10); x.gritPtr(0); const helpers = []; for (let i = 1; i < n; i++) helpers.push(make({ m: module, mem: memory, top: x.room(262144) }));
  const frame = { memory }; for (const k in x) if (k.startsWith('f_')) frame[k.slice(2)] = x[k]; ready = { x, frame, memory, n, helpers, owner: null }; return ready;
}
/** The crew, if nobody else has it. It works for one simulation. */
export const crewFor = (who) => (ready && (ready.owner ||= who) === who ? ready : null);
