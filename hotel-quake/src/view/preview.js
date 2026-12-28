// Quick preview while the sliders move: the plain frame of the building they describe, before anything is solved.
import * as THREE from 'three';
import { describe, SLAB_T } from '../physics/building.js';

export class Preview {
  constructor() {
    this.group = new THREE.Group(); this.group.visible = false; const box = new THREE.BoxGeometry(1, 1, 1);
    const make = (color, n) => { const m = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color, roughness: 0.9 }), n); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; this.group.add(m); return m; };
    this.slabs = make('#d8d6cd', 4000); this.cols = make('#a9a697', 6000); this.core = make('#8d8a7e', 900); this.m = new THREE.Matrix4();
  }
  show(params) {
    const b = describe(params), m = this.m, put = (mesh, i, x, y, z, w, h, d) => { m.makeScale(w, h, d); m.setPosition(x, y, z); mesh.setMatrixAt(i, m); };
    let s = 0, c = 0, k = 0; const T = Math.min(0.5, b.beamD);
    for (let l = 1; l <= b.stories; l++) for (const q of b.panels) if (s < 4000) put(this.slabs, s++, (b.gx[q.ix] + b.gx[q.ix + 1]) / 2, b.levelY[l] - T / 2, (b.gz[q.iz] + b.gz[q.iz + 1]) / 2, q.w + 0.5, T, q.d + 0.5);
    for (let l = 0; l < b.stories; l++) { const w = b.colSizes[l], h = b.storyH[l]; for (const j of b.joints) if (c < 6000) put(this.cols, c++, j.x, b.levelY[l] + h / 2 - SLAB_T / 2, j.z, w, h, w);
      if (b.params.core) for (const e of b.beams) if (b.isCore(e) && k < 900) { const p = b.joints[e.a]; put(this.core, k++, p.x + (e.alongZ ? 0 : e.len / 2), b.levelY[l] + h / 2, p.z + (e.alongZ ? e.len / 2 : 0), e.alongZ ? b.coreT : e.len, h, e.alongZ ? e.len : b.coreT); } }
    this.slabs.count = s; this.cols.count = c; this.core.count = k; for (const q of [this.slabs, this.cols, this.core]) q.instanceMatrix.needsUpdate = true; this.group.visible = true; return b;
  }
  hide() { this.group.visible = false; }
}
