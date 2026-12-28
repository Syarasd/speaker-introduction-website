import { makeRecord, spectralAcceleration, G } from '../src/physics/ground.js';
const cases = [[5.5,20,'rock',.04],[6.5,20,'rock',.11],[7,10,'rock',.2],[7,10,'soft',.3],[7.8,10,'soft',.35],[7,10,'stiff',NaN],[8,8,'soft',NaN],[5,30,'stiff',NaN],[6.5,20,'stiff',NaN]];
for (const [M,R,soil,t] of cases) {
  const p=[],v=[],d=[],s2=[],s1=[],dur=[]; let drift=0;
  for (let seed=1; seed<=24; seed++) {
    const r = makeRecord({magnitude:M,distance:R,soil,directionDeg:0,seed});
    let pk=0; for (const a of r.ax) pk=Math.max(pk,Math.abs(a));
    p.push(pk/G); v.push(r.pgv); d.push(r.pgd); dur.push(r.duration);
    drift=Math.max(drift,Math.abs(r.dx[r.n-1])+Math.abs(r.vx[r.n-1]));
    s2.push(spectralAcceleration(r.ax,r.dt,2.2)/G); s1.push(spectralAcceleration(r.ax,r.dt,.5)/G);
  }
  const med=a=>a.slice().sort((x,y)=>x-y)[a.length>>1];
  console.log(`M${M} ${R}km ${soil}`.padEnd(18),'PGA',med(p).toFixed(3),'target',t,' [',Math.min(...p).toFixed(3),Math.max(...p).toFixed(3),'] PGV',med(v).toFixed(2),'PGD',med(d).toFixed(2),'Sa.5',med(s1).toFixed(2),'Sa2.2',med(s2).toFixed(3),'dur',med(dur).toFixed(0),'endDrift',drift.toExponential(1));
}
