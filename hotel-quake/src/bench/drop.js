// The drop test of the bench: one beam, column or slab falls or is loaded, with the breaking and the drawing of the hotel.
import * as THREE from 'three';
import { DropLab, initPhysics, TICK } from '../physics/droplab.js';
import { Pieces } from '../view/pieces.js';
import { RubbleView } from '../view/rubbleview.js';
import { TieBars } from '../view/ties.js';
import { Rods, steelMaterial, concreteMaterial } from '../view/rcmember.js';
const SHOWN = new Set(['grit', 'heap', 'wires', 'drape', 'crackline']);
export class DropView {
  constructor(scene, renderer, camera) { this.scene = scene; this.R = renderer; this.camera = camera; this.lab = new DropLab(); this.running = false; this.bars = new TieBars(); }
  static ready() { return initPhysics(); }
  start(o) {
    this.stop(); this.group = new THREE.Group(); this.scene.add(this.group); this.lab.start(o); this.o = o; this.t = 0; this.left = 0; this.ties = new Map(); this.pose = new Map(); this.looks = { wall: '#cfc8b8', frame: '#dcdcd6', rail: '#c9c9c2' };
    this.pieces = new Pieces({ small: true }); this.pieces.limit = 5e5; this.rubble = new RubbleView(); this.rods = new Rods(steelMaterial(), 60000); this.group.add(this.pieces.group, this.rubble.group, this.rods.mesh); this.take(); this.draw(true); return this;
  }
  stop() { this.running = false; if (!this.group) return; this.scene.remove(this.group); this.pieces.dispose(); this.rubble.dispose(); this.rods.g.dispose(); this.group = null; }
  take() {
    const s = this.lab.s, M = []; for (const e of s.events) { if (e.k === 'root') this.pieces.root(e); else if (e.k === 'spawn') { if (e.kind === 13) { this.pieces.add(e, this.looks); this.pose.set(e.id, { p: [0, 0, 0], q: [0, 0, 0, 1] }); } } else if (e.k === 'gone') { this.pieces.show(e.id, false); this.pose.delete(e.id); } else if (e.k === 'tie') this.ties.set(e.id, e); else if (e.k === 'untie') this.ties.delete(e.id); else if (SHOWN.has(e.k)) M.push(e); } s.events = [];
    for (const b of s.bodies) if (b.state && b.kind === 13) { const o = b.id * 7, P = this.pose.get(b.uid), B = s.BP; if (!P) continue; for (let k = 0; k < 3; k++) P.p[k] = B[o + k]; for (let k = 0; k < 4; k++) P.q[k] = B[o + 3 + k]; this.pieces.set(b.uid, B, o); this.pieces.show(b.uid, true); }
    for (const e of M) if (e.k === 'grit' || e.k === 'heap') this.rubble.mark(e); else this.pieces.mark(e);
  }
  run(t) { for (this.left += t; this.left > 1e-6; this.left -= TICK) this.lab.step(); this.take(); }
  draw(all = false) { if (!this.group) return; if (all) this.rubble.finish(this.camera.position); this.rubble.update(this.lab.s.time, this.camera.position); this.pieces.update(this.camera, this.R.domElement.height, 5e5, all); this.rods.start(); this.bars.draw(this.rods, this.ties, (id) => this.pose.get(id), () => null, this.camera.position, 900, 60); this.rods.finish(); }
  says() { const q = this.lab.look(); return this.o.how === 'gap' ? (this.lab.cracked ? `It cracked with ${(this.lab.cracked / 1000).toFixed(1)} tonnes on its middle, and folded at ${this.lab.folded ? (this.lab.folded / 1000).toFixed(1) + ' tonnes' : 'more than that'}.` : `${(this.lab.load / 1000).toFixed(1)} tonnes on its middle.`) : `${q.lumps} lump${q.lumps === 1 ? '' : 's'}, the longest ${q.biggest.toFixed(1)} m. ${Math.round(q.held * 100)}% still hangs together on its bars, ${Math.round((1 - q.pieces) * 100)}% has become loose rubble.`; }
}
