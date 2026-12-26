// The live picture: one speaker, eight chapters, and whatever the music is doing to them.
import * as THREE from 'three';
import { Stage, G, srgb } from './stage.js';
import { bake, KEYS } from './surface.js';
import { buildSpeaker, STRAP_SEEN } from './speaker.js';
import { buildWeave } from './weave.js';
import { buildCore, buildWaves } from './core.js';
import { buildCup } from './cup.js';
import { buildPond, LEVEL } from './pond.js';
import { TABLE_Y } from './photo.js';
import { pose, blend } from './poses.js';
import { WORLDS, clamp, mix, smooth } from './worlds.js';

const V = (a) => new THREE.Vector3(...a);
const PAINT = Object.fromEntries(Object.entries(WORLDS).map(([k, w]) => [k, { top: srgb(w.top), bot: srgb(w.bot), clear: w.plate ? 0 : 1, env: w.env }]));

export class Show {
  constructor(canvas, small) {
    const st = this.stage = new Stage(canvas); st.small = small; bake(st);
    const sp = this.sp = buildSpeaker(), add = (o) => (st.scene.add(o), o); add(sp.root);
    this.weave = buildWeave(small); sp.root.add(this.weave.mesh);
    this.core = buildCore(sp, small); sp.root.add(this.core.root); sp.root.add(this.core.coal);
    this.waves = buildWaves(); sp.root.add(this.waves.root); this.waves.u.tEcho.value = st.echo;
    this.cup = buildCup(); this.cup.root.position.set(1.24, TABLE_Y, 1.10); add(this.cup.root);
    this.pond = buildPond(st, small); add(this.pond.mesh);
    this.shake = 0; this.spin = 0; this.slow = 0; this.count = 0; this.auto = true;
    this.beat = { last: 0, push: 0 };
  }
  async ready() {
    const once = () => this.draw({ a: 'room', ua: 0, t: 0 }, QUIET, 0, 0, true), gl = this.stage.renderer.getContext(), px = new Uint8Array(4);
    once(); await this.stage.renderer.compileAsync(this.stage.scene, this.stage.camera).catch(() => {});
    // Two timed frames tell how sharp a picture this machine can keep moving.
    let ms = 1e3; for (let i = 0; i < 3; i++) { const t = performance.now(); once(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i) ms = Math.min(ms, performance.now() - t); if (ms > 60 && i) break; }
    if (ms > 13) { this.stage.quality = Math.max(0.5, Math.min(1, Math.sqrt(13 / ms))); this.stage.resize(this.L.w, this.L.h); }
  }
  resize(L) { this.L = L; this.stage.resize(L.w, L.h); }

  // cut: { a, ua, b, ub, t, from }  a and b are chapters, t the way between them; `from` replaces a's pose after a jump
  draw(cut, au, now, dt, dry) {
    const { stage: st, sp, L } = this, { part, M } = sp, b = cut.b || cut.a, t = cut.b ? clamp(cut.t) : 0;
    let A = cut.from || pose(cut.a, cut.ua, L), B = cut.b ? pose(b, cut.ub, L) : A;
    // Through the cloth: the light swallows the view, and by the time it fades we are somewhere else.
    const burst = !cut.from && cut.b && ((cut.a === 'cloth' && b === 'inside') || (cut.a === 'inside' && b === 'cloth'));
    let s;
    if (burst) { const k = cut.a === 'cloth' ? t : 1 - t, C = cut.a === 'cloth' ? A : B, I = cut.a === 'cloth' ? B : A; s = k < 0.16 ? { ...C } : { ...I, size: I.size * mix(2.1, 1, smooth(0.16, 1, k)), open: mix(0.35, 1, smooth(0.16, 1, k)) }; s.flood = k < 0.16 ? mix(C.flood, 1, smooth(0, 0.13, k)) : 1 - smooth(0.18, 0.66, k); }
    else s = blend(A, B, smooth(0, 1, t));
    this.state = s;
    const wipe = burst ? (cut.a === 'cloth' ? (t < 0.16 ? 0 : 1) : (t < 0.84 ? 0 : 1)) : smooth(0.14, 0.90, t), tint = burst ? wipe : smooth(0.12, 0.72, t);
    this.front = { a: cut.a, b, r: wipe * Math.hypot(L.w, L.h) * 1.12, done: t <= 0 ? 0 : wipe }; const { low, mid, high } = au, on = au.power;

    /* light */
    const pa = PAINT[cut.a], pb = PAINT[b], u = st.u;
    st.scene.environment = st.env[pa.env]; G.envMapB.value = st.env[pb.env]; G.envMix.value = tint;
    G.uTime.value = now % 1000; G.uLow.value = low; G.uMid.value = mid; G.uHigh.value = high; G.uCube.value = au.cube; G.uSunSpec.value = s.spec;
    const d = V(s.sunDir).normalize(); st.sun.position.copy(d).multiplyScalar(5.5); st.sun.color.setRGB(...s.sunCol); st.sun.intensity = s.sun;
    STRAP_SEEN.uStrapIn.value.set(...s.strapIn); STRAP_SEEN.uStrapOn.value = 1 - s.open;
    const glow = (0.90 + 0.55 * low + 0.12 * mid) * mix(0.02, 1, on) * au.light;
    sp.lamp.intensity = s.lamp * glow; M.uLight.uPow.value = s.pow * glow; M.uLight.uDial.value = s.dial; M.uLight.uVol.value = au.vol; M.uLight.uHot.value = s.dial;
    M.uGlass.uOn.value = on; M.uGlass.uKey.value.set(...au.key); M.uLeather.uAge.value = au.age;

    /* parts */
    const e = s.open, o = e * e * (3 - 2 * e), one = au.one, kick = low * 0.020;
    part.clothTop.position.y = 0.34 * o; part.clothBot.position.y = -0.30 * o; part.top.position.y = 0.60 * o; part.strap.position.y = 0.72 * o; part.base.position.y = -0.60 * o;
    for (const [n, k] of [['right', 1], ['left', 1 - one]]) { part[n + 'Plate'].position.x = 0.34 * o; part[n + 'Saddle'].position.x = 0.34 * o; part[n + 'Ring'].position.x = 0.60 * o; part[n + 'Disc'].position.x = 0.82 * o + kick * k; }
    const { core, weave, waves, cup, pond } = this;
    core.root.visible = s.core > 0.001; core.dr.visible = core.dl.visible = core.df.visible = s.core > 0.6;
    core.dr.position.x = 0.30 * o; core.dl.position.x = -0.30 * o; core.df.position.z = 0.70 * o; core.front.mover.position.x = mid * 0.014; core.right.mover.position.x = kick; core.left.mover.position.x = kick * (1 - one);
    core.coal.intensity = s.coal * (1.5 + 1.3 * low + 0.6 * mid) * s.core; core.u.uCoal.value = s.coal * (0.62 + 0.40 * low + 0.25 * mid) * (s.core > 0.6 ? 0.8 : 1); core.u.uFire.value = s.coal * (0.35 + 0.9 * low);
    M.uCloth.uLit.value = o * (0.018 + 0.05 * mid) + s.thread * 0.05; M.uPlate.uAir.value = high * mix(0.12, 1.5, o);
    weave.mesh.visible = s.door > 2.5; M.uCloth.uDoor.value.set(weave.u.uCell.value.x, weave.u.uCell.value.y, weave.mesh.visible ? s.door - 1.3 : 0); weave.u.uR.value = Math.max(0.01, s.door); weave.u.uPart.value = s.part; weave.u.uGlow.value = s.thread * (0.85 + 0.4 * mid); weave.u.uHum.value = mid * s.thread; weave.keep(Math.hypot(L.w, L.h) * 0.5 * Math.max(0.004, s.close) / (s.size * s.dist * 0.0124) * 1.25 + 2);
    waves.root.visible = s.waves > 0.01; waves.u.uT.value = now; waves.u.uPull.value = o; waves.u.uAmt.value.setScalar(s.waves);

    /* the espresso test: with one disc the whole ball recoils, and the table passes it on */
    this.shake = one * low * s.cup; const j = this.shake, w = now * 71;
    sp.root.position.set(-0.034 * j, 0.004 * j * Math.abs(Math.sin(w * 0.5)), 0); sp.root.rotation.set(0, this.spin, 0.010 * j * Math.sin(w * 0.37));
    cup.root.visible = s.cup > 0.01; if (cup.root.visible) { const k = smooth(0, 1, s.cup); cup.root.scale.setScalar(Math.max(0.001, k)); cup.root.position.y = TABLE_Y + j * 0.012 * Math.abs(Math.sin(w)); cup.root.rotation.set(j * 0.014 * Math.sin(w * 0.9), j * 0.05 * Math.sin(w * 0.23), j * 0.014 * Math.cos(w * 1.1)); cup.cup.rotation.x = j * 0.022 * Math.sin(w * 1.3); cup.u.uRip.value = clamp(j * 1.5 + one * 0.10); }

    /* camera */
    st.look({ ...s, f: s.size * s.dist }); this.scale = s.size;
    const c = st.toScreen(sp.root.position); this.center = c;
    u.uC.value.copy(sp.root.position); u.uSunA.value.copy(d); u.uSunB.value.copy(d);
    u.uA1.value.copy(pa.top); u.uA2.value.copy(pa.bot); u.uB1.value.copy(pb.top); u.uB2.value.copy(pb.bot);
    u.uAp.value.set(pa.clear, A.floor, A.pool, A.rings); u.uBp.value.set(pb.clear, B.floor, B.pool, B.rings);
    const cx = clamp(c.x, 0, L.w), cy = clamp(c.y, 0, L.h);
    u.uWc.value.set(cx * st.pr, (L.h - cy) * st.pr); u.uWipe.value = wipe; u.uWarp.value = burst ? 0 : 1; u.uTime.value = now % 97; u.uExposure.value = s.expo; u.uBloomK.value = s.bloom; u.uGround.value = s.ground; u.uBody.value = s.body; u.uFlood.value = s.flood; u.uEcho.value = 1; u.uShade.value.set(s.shade, s.fade[0], s.fade[1], L.tall ? 1 : 0); u.uShadeC.value.lerpVectors(pa.bot, pb.bot, tint);

    /* the pool */
    const inPond = cut.a === 'shape' || b === 'shape'; pond.mesh.visible = inPond && !dry;
    if (inPond) {
      const diag = Math.hypot(u.uRes.value.x, u.uRes.value.y); pond.u.uWipeAt.value.set(u.uWc.value.x, u.uWc.value.y, wipe * diag * 1.12, cut.a === b || t <= 0 ? 0 : b === 'shape' ? 1 : 2);
      if (L.tall) pond.u.uCalm.value.set((L.h - L.free.shape.y1 - 16) * st.pr, (L.h - L.free.shape.y1 + 66) * st.pr, 0.12, 1); else pond.u.uCalm.value.set(L.w * 0.40 * st.pr, L.w * 0.52 * st.pr, 0.35, 0);
      const rise = Math.max(0, low - this.beat.last); this.beat.last = low; this.beat.push = Math.max(this.beat.push * Math.exp(-dt * 40), rise > 0.03 ? Math.min(1, rise * 2.4) : 0);
      if (dt > 0) pond.run(dt, this.beat.push, mid * 0.55 * au.hum); else if (!pond.u.tWave.value) pond.run(1 / 60, 0, 0);
    }

    /* sound crossing the floor */
    const q = st.echo.image.data; for (let i = 0; i < 256; i++) for (let k = 0; k < 3; k++) q[i * 4 + k] = au.level(k, i / 255 * 2.1); st.echo.needsUpdate = true;

    sp.root.updateMatrixWorld(true); STRAP_SEEN.uObj.value.copy(sp.root.matrixWorld).invert(); st.renderer.shadowMap.needsUpdate = true;
    if (pond.mesh.visible) { st.mirror(LEVEL, pond.mesh); pond.u.tMir.value = st.mir.texture; pond.u.uMir.value.copy(st.mvp); }
    st.render();
  }

  // Slow machine? Give up pixels before giving up smoothness.
  pace(ms) {
    if (!this.auto) return; this.slow = this.slow * 0.92 + ms * 0.08; if (++this.count < (this.slow > 40 ? 16 : 45)) return; this.count = 0;
    if (this.slow > 25 && this.stage.quality > 0.5) { this.stage.quality = Math.max(0.5, this.stage.quality - 0.17); this.stage.resize(this.L.w, this.L.h); }
  }

  keySpots() { const v = new THREE.Vector3(); return Object.fromEntries(Object.entries(KEYS).map(([k, [x, z]]) => { v.set(x, 0.8128, z).applyMatrix4(this.sp.root.matrixWorld); const p = this.stage.toScreen(v); return [k, { x: p.x, y: p.y }]; })); }
  // Where on the light ring a screen point falls: 0 at the back, going round clockwise.
  ringAt(x, y) { const p = this.stage.onLevel(x, y, 0.815); if (!p) return null; const a = Math.atan2(p.x, -p.z) / (Math.PI * 2); return { r: Math.hypot(p.x, p.z), a: a < 0 ? a + 1 : a }; }
  poolAt(x, y) { return this.stage.onLevel(x, y, LEVEL); }
}
export const QUIET = { low: 0, mid: 0, high: 0, power: 1, light: 1, cube: 0, vol: 0.7, key: [9, 9, 0, 0], age: 0, one: 0, hum: 1, level: () => 0 };
