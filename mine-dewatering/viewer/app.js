// Viewer for the dewatering kit. Everything is in Blender axes: metres, Z up.
import * as THREE from 'three';
import { OrbitControls } from './vendor/controls/OrbitControls.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/libs/meshopt_decoder.module.js';

const $ = id => document.getElementById(id);
const num = n => n.toLocaleString('en-US');
THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

const SLOT = { M_Overburden_Soil: '#b98a5a', M_Interburden_Rock: '#9a9690', M_Coal_Seam: '#2b2c31', M_Haul_Road_Gravel: '#cdbb9a', M_Sump_Mud: '#6f5138', M_Riprap_Rock: '#7f8b93', M_Water_Surface: '#3f7f93', M_Concrete_Pad: '#dedcd6', M_Rusted_Steel: '#a4512b', M_Painted_Steel: '#f0b323', M_Painted_Steel_Dark: '#3b4a63', M_Galvanized_Steel: '#aebac4', M_Stainless_Steel: '#dfe6ea', M_Cast_Iron: '#4d6fa8', M_Bare_Steel: '#8b8f94', M_Engine_Paint: '#e07b1f', M_Radiator_Core: '#5d5f63', M_Brass_Fitting: '#c9a227', M_Safety_Paint: '#d4322c', M_HDPE_Pipe: '#26282c', M_Rubber_Hose: '#684a60', M_Black_Plastic: '#3a463a', M_Glass: '#8fd0e6', M_Gauge_Face: '#ffffff' };
const GROUND = new Set(['M_Overburden_Soil', 'M_Interburden_Rock', 'M_Coal_Seam', 'M_Haul_Road_Gravel', 'M_Sump_Mud', 'M_Riprap_Rock']);
const STOPS = { 'Whole mine': [[88, -108, 112], [2, 8, 3]], 'Pump station': [[18, -13, 9], [-1, 4.5, 1]], 'Pump unit': [[9.6, 1.2, 3.6], [1.9, 2.6, 1.9]], Intake: [[7.5, -12.5, 1.6], [-1, -5.2, -1.4]], Pipeline: [[20, 3, 14], [-3, 36, 10]], Chutes: [[2, 9, 8], [14, 30, 5]], Outfall: [[26, 62, 37], [13.5, 71.5, 29.5]] };

const canvas = $('view');
const gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
gl.setPixelRatio(Math.min(devicePixelRatio, 2));
gl.toneMapping = THREE.NeutralToneMapping;
gl.toneMappingExposure = 1.0;
gl.shadowMap.enabled = true;
gl.shadowMap.type = THREE.PCFShadowMap;
gl.shadowMap.autoUpdate = false;

const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(38, 1, 0.05, 1500);
const ctl = new OrbitControls(cam, canvas);
ctl.enableDamping = true; ctl.dampingFactor = 0.12; ctl.maxDistance = 420; ctl.minDistance = 0.15; ctl.zoomToCursor = true;
const sky = new THREE.HemisphereLight('#eaf0f6', '#7d7467', 1.15); sky.position.set(0, 0, 1);
const sun = new THREE.DirectionalLight('#fff1dc', 2.9);
sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
const SUN = new THREE.Vector3(-0.70, -0.46, 0.66).normalize();
scene.add(sky, sun, sun.target);

const mine = new THREE.Group(), solo = new THREE.Group(), marks = new THREE.Group();
scene.add(mine, solo, marks);
let S, geo = new Map(), mats = {}, mode = 'clay', alone = null, picked = null, dirty = true;
const on = { pivots: false, hulls: false, wire: false };
const inst = [];                                                             // {asset, name, folder, M, box}

// ------------------------------------------------------------------ looks
const checker = (() => {                                                     // one UV tile = 2 m, squares of 25 cm
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d');
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const warm = (x >> 2) + (y >> 2) & 1;
    g.fillStyle = (x + y) & 1 ? (warm ? '#e9ab86' : '#eceae5') : '#4b4d51';
    g.fillRect(x * 128, y * 128, 128, 128);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
})();
function material(slot) {
  if (mats[slot]) return mats[slot];
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: GROUND.has(slot) ? 0.95 : 0.62, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  m.userData.slot = slot; mats[slot] = m; dress(m); return m;
}
function dress(m) {
  const s = m.userData.slot, see = s === 'M_Water_Surface' || (s === 'M_Glass' && mode !== 'slots');
  m.color.set(mode === 'slots' ? SLOT[s] : mode === 'uv' ? '#ffffff' : s === 'M_Water_Surface' ? '#4f7f8c' : GROUND.has(s) ? '#a09a90' : '#efebe3');
  m.map = mode === 'uv' ? checker : null;
  m.transparent = see; m.opacity = see ? (s === 'M_Glass' ? 0.28 : 0.66) : 1; m.depthWrite = !see;
  m.roughness = s === 'M_Water_Surface' ? 0.18 : GROUND.has(s) ? 0.95 : 0.62;
  m.needsUpdate = true;
}
const wireMat = new THREE.MeshBasicMaterial({ color: '#0d2b33', wireframe: true, transparent: true, opacity: 0.38 });
const axisMat = new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false }), hullMat = new THREE.LineBasicMaterial({ color: '#0f8f5b' }), boxMat = new THREE.LineBasicMaterial({ color: '#0d6b80' });

function background() { scene.background = new THREE.Color(getComputedStyle(document.body).backgroundColor); dirty = true; }
new MutationObserver(background).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', background);
background();

// ------------------------------------------------------------------ loading
async function model(url, size) {                                            // kit.json: the compressed GLB as lines of base64
  const lines = JSON.parse(await received(url, size));
  return new Blob(lines.map(s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; })).arrayBuffer();
}
async function received(url, size) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  const rd = r.body.getReader(), out = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; out.push(value); n += value.length; $('pct').style.width = Math.min(100, n / size * 100) + '%'; $('what').textContent = `Loading the model, ${(n / 1e6).toFixed(1)} of ${(size / 1e6).toFixed(1)} MB`; }
  return new Blob(out).text();
}
async function load() {
  S = await (await fetch('data/scene.json')).json();
  listing('');
  const buf = await model('data/kit.json', S.model_bytes);
  $('what').textContent = 'Building the scene';
  await MeshoptDecoder.ready;
  const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buf, '');
  g.scene.updateMatrixWorld(true);
  S.assets.forEach((a, i) => {
    a.parts = [];
    const o = g.scene.getObjectByName(a.name);
    o.traverse(m => { if (m.isMesh) { const q = m.geometry; if (!q.attributes.color) q.setAttribute('color', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 3).fill(1), 3)); a.parts.push([q, m.material.name.replace(/\.\d+$/, '')]); } });
    a.box = new THREE.Box3(new THREE.Vector3(-a.size[0] / 2, -a.size[1] / 2, 0), new THREE.Vector3(a.size[0] / 2, a.size[1] / 2, a.size[2]));
    geo.set(i, a);
  });
  for (const r of S.instances) {
    const M = new THREE.Matrix4().set(...r.slice(3), 0, 0, 0, 1);
    inst.push({ asset: r[0], name: r[1], folder: r[2], M, inv: M.clone().invert() });
  }
  for (const [i, a] of geo) {                                                // one instanced mesh per asset and slot
    const here = inst.filter(q => q.asset === i); if (!here.length) continue;
    for (const [q, slot] of a.parts) {
      const m = new THREE.InstancedMesh(q, material(slot), here.length);
      here.forEach((h, k) => m.setMatrixAt(k, h.M)); m.computeBoundingSphere();
      m.castShadow = slot !== 'M_Water_Surface' && slot !== 'M_Glass'; m.receiveShadow = true; m.renderOrder = slot === 'M_Water_Surface' ? 2 : 0;
      mine.add(m);
    }
  }
  $('load').remove(); $('poster').style.opacity = 0; setTimeout(() => $('poster').remove(), 600);
  $('modes').hidden = false; tools(); go('Whole mine', true);
  const tris = inst.reduce((s, q) => s + S.assets[q.asset].tris, 0);
  $('sum').textContent = `${S.assets.length} static meshes for Unreal Engine 5. The mine places them ${inst.length} times, ${(tris / 1e6).toFixed(1)} million triangles.`;
}

// ------------------------------------------------------------------ camera and shadow
let fly = null;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function view(p, t, now) {
  p = new THREE.Vector3(...p); t = new THREE.Vector3(...t);
  const wide = canvas.clientWidth / canvas.clientHeight;                     // stay back on tall screens
  if (wide < 1.35) p.sub(t).multiplyScalar(Math.min(2.1, 1.35 / wide)).add(t);
  if (now || calm.matches) { cam.position.copy(p); ctl.target.copy(t); ctl.update(); fly = null; light(); } else fly = { p0: cam.position.clone(), t0: ctl.target.clone(), p, t, s: performance.now() };
  dirty = true;
}
function light() {
  const d = cam.position.distanceTo(ctl.target), r = alone ? Math.max(...S.assets[alone.i].size) * 0.9 + 1 : THREE.MathUtils.clamp(d * 0.75, 9, 135), c = sun.shadow.camera;
  const t = alone ? new THREE.Vector3(0, 0, S.assets[alone.i].size[2] / 2) : ctl.target;
  const from = SUN.clone(); if (alone && alone.front > 0) from.set(0.45, 0.62, 0.66).normalize();
  sun.target.position.copy(t); sun.position.copy(t).addScaledVector(from, r * 2.2 + 60);
  c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = r * 4.4 + 130; c.updateProjectionMatrix();
  sun.shadow.normalBias = r / 1400; sun.shadow.radius = 2.2; gl.shadowMap.needsUpdate = true; dirty = true;
}
ctl.addEventListener('change', () => dirty = true);
let wait; ctl.addEventListener('end', () => { clearTimeout(wait); wait = setTimeout(light, 180); });
canvas.addEventListener('wheel', () => { clearTimeout(wait); wait = setTimeout(light, 260); }, { passive: true });
canvas.addEventListener('pointerdown', () => fly = null);
function go(name, now) {
  if (alone) close();
  view(...STOPS[name], now);
  for (const b of $('stops').querySelectorAll('[data-stop]')) b.setAttribute('aria-pressed', b.dataset.stop === name);
}

function clear() {                                                            // shift the picture out from under the card
  const w = canvas.clientWidth, h = canvas.clientHeight, c = $('card'); if (!w || !h) return;
  if (!alone || c.hidden) { cam.clearViewOffset(); dirty = true; return; }
  const side = c.offsetWidth < w * 0.6; cam.setViewOffset(w, h, side ? (c.offsetWidth + 14) / 2 : 0, side ? 0 : (c.offsetHeight + 20) / 2, w, h); dirty = true;
}

// ------------------------------------------------------------------ overlays
const AX = [[1, 0, 0, '#d4322c'], [0, 1, 0, '#2f8f3a'], [0, 0, 1, '#2a63c9']];
function axes(list, len) {
  const P = [], C = [], c = new THREE.Color(), v = new THREE.Vector3();
  for (const M of list) for (const [x, y, z, k] of AX) {
    v.setFromMatrixPosition(M); P.push(v.x, v.y, v.z);
    v.set(x * len, y * len, z * len).applyMatrix4(M); P.push(v.x, v.y, v.z); c.set(k); C.push(c.r, c.g, c.b, c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  const l = new THREE.LineSegments(g, axisMat); l.renderOrder = 5; return l;
}
function sockets(a) {
  return a.sockets.map(s => { const x = new THREE.Vector3(s[3], s[4], s[5]), y = new THREE.Vector3(0, 0, 1); if (Math.abs(x.z) > 0.9) y.set(0, 1, 0); const z = new THREE.Vector3().crossVectors(x, y).normalize(); y.crossVectors(z, x); return new THREE.Matrix4().makeBasis(x, y, z).setPosition(s[0], s[1], s[2]); });
}
const hullEdges = new Map();
function hull(i) {
  if (!hullEdges.has(i)) {
    const P = [];
    for (const [v, f] of S.assets[i].hulls) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(f); P.push(...new THREE.EdgesGeometry(g, 12).attributes.position.array); }
    hullEdges.set(i, new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(P, 3)));
  }
  return hullEdges.get(i);
}
function overlay() {
  for (const c of [...marks.children]) { marks.remove(c); if (c.userData.own) c.geometry.dispose(); }
  const put = (o, own) => { o.userData.own = own; marks.add(o); };
  if (!S || !inst.length) return;
  const shown = alone ? [{ asset: alone.i, M: new THREE.Matrix4() }] : inst;
  if (on.pivots) {
    put(axes(shown.map(q => q.M), alone ? Math.max(0.12, Math.max(...S.assets[alone.i].size) * 0.14) : 0.9), true);
    const s = shown.flatMap(q => sockets(S.assets[q.asset]).map(m => m.premultiply(q.M))); if (s.length) put(axes(s, alone ? Math.max(0.08, Math.max(...S.assets[alone.i].size) * 0.08) : 0.45), true);
  }
  if (on.hulls) for (const q of shown) if (S.assets[q.asset].hulls.length) { const l = new THREE.LineSegments(hull(q.asset), hullMat); l.applyMatrix4(q.M); put(l); }
  if (on.wire) for (const q of alone ? shown : picked ? [picked] : []) for (const [g] of S.assets[q.asset].parts) { const m = new THREE.Mesh(g, wireMat); m.applyMatrix4(q.M); put(m); }
  if (picked && !alone) { const b = S.assets[picked.asset].box, g = new THREE.EdgesGeometry(new THREE.BoxGeometry(...b.getSize(new THREE.Vector3()).toArray())); const l = new THREE.LineSegments(g, boxMat); l.position.copy(b.getCenter(new THREE.Vector3())); l.updateMatrix(); l.applyMatrix4(picked.M); put(l, true); }
  dirty = true;
}

// ------------------------------------------------------------------ one asset alone
const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 72), new THREE.ShadowMaterial({ opacity: 0.30 })); floor.receiveShadow = true;
const grid = new THREE.GridHelper(20, 20, '#0d6b80', '#7b766c'); grid.rotation.x = Math.PI / 2; grid.material.transparent = true; grid.material.opacity = 0.45;
const man = new THREE.Group();
{ const m = new THREE.MeshStandardMaterial({ color: '#0d6b80', roughness: 0.7 }); const add = (g, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; man.add(o); };
  const up = g => g.rotateX(Math.PI / 2); add(up(new THREE.CapsuleGeometry(0.15, 0.46, 6, 16)), 0, 0, 1.16); add(new THREE.SphereGeometry(0.115, 20, 14), 0, 0, 1.685); for (const s of [-1, 1]) { add(up(new THREE.CapsuleGeometry(0.075, 0.66, 4, 12)), 0, s * 0.10, 0.44); add(up(new THREE.CapsuleGeometry(0.05, 0.50, 4, 10)), 0, s * 0.235, 1.12); } }
function open(i) {
  const a = S.assets[i], big = Math.max(...a.size), front = /Pump_01|Walkway/.test(a.name) ? 1 : -1;      // the pump shows its service side
  alone = { i, front, back: alone ? alone.back : [cam.position.toArray(), ctl.target.toArray()] }; picked = null;
  mine.visible = false; solo.clear();
  for (const [g, s] of a.parts) { const m = new THREE.Mesh(g, material(s)); m.castShadow = s !== 'M_Glass'; m.receiveShadow = true; solo.add(m); }
  const cell = big > 40 ? 10 : big > 1.5 ? 1 : 0.1, span = Math.ceil(big * 1.5 / cell) + 2; grid.scale.setScalar(cell * span / 20); grid.geometry.dispose(); grid.geometry = new THREE.GridHelper(20, span, '#0d6b80', '#7b766c').geometry; grid.position.z = -0.002; floor.scale.setScalar(big * 3); floor.position.z = -0.001;
  solo.add(grid, floor); if (big < 40 && big > 1.2) { man.position.set(-a.size[0] / 2 - 0.55, front * a.size[1] * 0.35, 0); solo.add(man); }
  const d = big * 1.40 + 0.35, t = [0, 0, a.size[2] * 0.45]; view([d * 0.80, front * d * 0.95, t[2] + d * 0.52], t, true);
  light(); card(a); clear(); listing($('find').value); overlay(); tools(); drawer(false);
  for (const b of $('stops').querySelectorAll('[data-stop]')) b.setAttribute('aria-pressed', false);
}
function close() { const b = alone.back; alone = null; solo.clear(); mine.visible = true; $('card').hidden = true; clear(); listing($('find').value); overlay(); tools(); view(...b, true); }

// ------------------------------------------------------------------ picking
const ray = new THREE.Raycaster(), tmp = new THREE.Ray(), hitMesh = new THREE.Mesh(), at = new THREE.Vector3();
function pick(x, y) {
  const r = canvas.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), cam);
  const c = [];
  for (const q of inst) { tmp.copy(ray.ray).applyMatrix4(q.inv); if (tmp.intersectBox(S.assets[q.asset].box, at)) c.push([at.applyMatrix4(q.M).distanceTo(ray.ray.origin), q]); }
  c.sort((a, b) => a[0] - b[0]); let best = Infinity, who = null;
  for (const [d, q] of c) { if (d > best) break; if (S.assets[q.asset].name === 'SM_Sump_Water') continue; for (const [g] of S.assets[q.asset].parts) { hitMesh.geometry = g; hitMesh.material = wireMat; hitMesh.matrixWorld.copy(q.M); const h = []; hitMesh.raycast(ray, h); for (const k of h) if (k.distance < best) { best = k.distance; who = q; } } }
  return who;
}
let down = null;
canvas.addEventListener('pointerdown', e => down = [e.clientX, e.clientY, performance.now()]);
canvas.addEventListener('pointerup', e => {
  if (!down || alone || !inst.length || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6 || performance.now() - down[2] > 500) return;
  picked = pick(e.clientX, e.clientY); overlay(); tools(); if (picked) card(S.assets[picked.asset], picked); else $('card').hidden = true;
});

// ------------------------------------------------------------------ interface
function el(tag, text, attrs = {}) { const e = document.createElement(tag); if (text != null) e.textContent = text; for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }
function card(a, q) {
  const c = $('card'), m = v => v.toFixed(v < 1 ? 3 : 2); c.replaceChildren(el('h3', a.name), el('p', q ? q.folder.replaceAll('/', ', ') : a.group, { class: 'sub' }));
  const dl = el('dl'); for (const [k, v] of [['Size, m', a.size.map(m).join(' × ')], ['Triangles', num(a.tris)], ['Collision', a.hulls.length ? a.hulls.length + (a.hulls.length > 1 ? ' convex hulls' : ' convex hull') : a.group === 'Terrain' && !a.name.includes('Water') ? 'per triangle' : 'none'], ['Sockets', a.sockets.length || 'none'], ['FBX file', num(a.fbx_kb) + ' KB']]) dl.append(el('dt', k), el('dd', v));
  const ul = el('ul'); for (const s of a.slots) { const li = el('li'), b = el('b'); b.style.background = SLOT[s]; li.append(b, el('span', s, { title: S.slots[s] || '' })); ul.append(li); }
  const b = el('button', alone ? 'Back to the mine' : 'Show it alone', { class: 'go', id: 'go' }); b.onclick = () => alone ? close() : open(S.assets.indexOf(a));
  c.append(dl, ul, b); c.hidden = false; c.scrollTop = 0;
}
function listing(q) {
  q = q.trim().toLowerCase(); const L = $('list'), y = L.scrollTop; L.replaceChildren();
  const names = { PumpStation: 'Pump station', Intake: 'Intake', Pipeline: 'Discharge pipeline', Valves: 'Valves and gauges', Supports: 'Pipe supports', Drainage: 'Drainage', Terrain: 'Pit terrain', Rocks: 'Loose rock' };
  for (const g in names) {
    const A = S.assets.map((a, i) => [a, i]).filter(([a]) => a.group === g && (!q || (a.name + ' ' + a.slots.join(' ')).toLowerCase().includes(q))).sort((a, b) => a[0].name.localeCompare(b[0].name)); if (!A.length) continue;
    L.append(el('h2', names[g]));
    for (const [a, i] of A) { const b = el('button', null, { 'aria-current': !!alone && alone.i === i }); b.append(el('span', a.name.replace(/^SM_/, '').replaceAll('_', ' ')), el('span', num(a.tris))); b.onclick = () => inst.length && open(i); L.append(b); }
  }
  if (!L.children.length) L.append(el('h2', 'Nothing matches')); L.scrollTop = y;
}
$('find').addEventListener('input', e => S && listing(e.target.value));
function tools() {
  const M = $('modes'); M.replaceChildren();
  for (const [k, n] of [['clay', 'Clay'], ['slots', 'Material slots'], ['uv', 'UV checker']]) { const b = el('button', n, { 'aria-pressed': mode === k, id: 'm-' + k }); b.onclick = () => { mode = k; Object.values(mats).forEach(dress); dirty = true; tools(); }; M.append(b); }
  M.append(el('i'));
  for (const [k, n] of [['pivots', 'Pivots and sockets'], ['hulls', 'Collision'], ['wire', 'Wireframe']]) { if (k === 'wire' && !alone && !picked) continue; const b = el('button', n, { 'aria-pressed': on[k], id: 't-' + k }); b.onclick = () => { on[k] = !on[k]; overlay(); tools(); }; M.append(b); }
}
for (const n in STOPS) { const b = el('button', n, { 'data-stop': n, 'aria-pressed': n === 'Whole mine' }); b.onclick = () => inst.length && go(n); $('stops').append(b); }
const drawer = v => $('side').classList.toggle('on', v);
$('open').onclick = () => drawer(true); $('close').onclick = () => drawer(false);
addEventListener('keydown', e => { if (e.key === 'Escape') { if ($('side').classList.contains('on')) drawer(false); else if (alone) close(); else if (picked) { picked = null; $('card').hidden = true; overlay(); tools(); } } });

// ------------------------------------------------------------------ loop, drawn only when something changed
const fit = new ResizeObserver(() => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; gl.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); clear(); dirty = true; }); fit.observe($('view').parentElement);
function frame(t) {
  requestAnimationFrame(frame);
  if (fly) { const k = Math.min(1, (t - fly.s) / 900), e = k * k * (3 - 2 * k); cam.position.lerpVectors(fly.p0, fly.p, e); ctl.target.lerpVectors(fly.t0, fly.t, e); dirty = true; if (k === 1) { fly = null; light(); } }
  ctl.update();
  if (!dirty) return; dirty = false;
  const d = cam.position.distanceTo(ctl.target); cam.near = Math.max(0.02, d * 0.01); cam.far = d + 600; cam.updateProjectionMatrix();
  gl.render(scene, cam);
}
requestAnimationFrame(frame);
window.viewer = { go, alone: n => open(S.assets.findIndex(a => a.name === n)), get ready() { return inst.length > 0; }, set: (k, v) => { if (k === 'mode') { mode = v; Object.values(mats).forEach(dress); } else on[k] = v; overlay(); tools(); dirty = true; }, pick: n => { picked = inst.find(q => q.name === n); card(S.assets[picked.asset], picked); overlay(); tools(); } };
load().catch(e => { console.error(e); $('what').textContent = 'The model could not be loaded. Reload the page to try again.'; });
