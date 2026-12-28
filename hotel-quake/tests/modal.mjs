import { buildModel } from '../src/physics/model.js';
import { Frame } from '../src/physics/frame.js';
import { modes } from '../src/physics/modal.js';
for (const era of ['1970','modern']) {
  const m = buildModel(era); const f = new Frame(m);
  let t=performance.now(); const r = modes(f,6); 
  console.log(era,'weight MN',(m.weight/1e6).toFixed(1),'nt',m.nt,'omegaMax',r.omegaMax.toFixed(0),'dt limit undamped ms',(2000/r.omegaMax).toFixed(2),'modal ms',(performance.now()-t).toFixed(0));
  for (const q of r.modes) console.log('  T',q.period.toFixed(3),'mx',q.mx.toFixed(2),'mz',q.mz.toFixed(2));
  t=performance.now(); f.x.step(1000,0.0005); console.log('  ms per 1000 steps',(performance.now()-t).toFixed(0));
}
