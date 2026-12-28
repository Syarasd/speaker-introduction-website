// Fewer draw calls and fewer triangles without a visible difference: shapes that never move are joined by material, and
// shapes get a short list of their largest faces for shadows and for far away.
import * as THREE from 'three';
/** Joins all plain meshes in a group that share a material and the same kind of corners. What is instanced or marked userData.own stays. */
export function mergeStatic(group) {
  group.updateMatrixWorld(true); const inv = group.matrixWorld.clone().invert(), sets = new Map(), gone = [], M = new THREE.Matrix4(), N3 = new THREE.Matrix3(), v = new THREE.Vector3();
  group.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.userData.own || !o.frustumCulled || !o.geometry.attributes.normal || o.geometry.isInstancedBufferGeometry) return; const g = o.geometry, mats = Array.isArray(o.material) ? o.material : [o.material], n = g.index ? g.index.count : g.attributes.position.count, names = Object.keys(g.attributes).sort(), parts = Array.isArray(o.material) && g.groups.length ? g.groups : [{ start: 0, count: n, materialIndex: 0 }]; M.multiplyMatrices(inv, o.matrixWorld);
    for (const p of parts) { const mat = mats[p.materialIndex], key = `${mat.userData.same || mat.uuid} ${o.castShadow} ${o.receiveShadow} ${o.renderOrder} ${names.join()}`; let s = sets.get(key); if (!s) sets.set(key, (s = { mat, o, names, out: Object.fromEntries(names.map((k) => [k, []])), size: Object.fromEntries(names.map((k) => [k, g.attributes[k].itemSize])) })); N3.getNormalMatrix(M);
      for (let i = p.start; i < p.start + p.count && i < n; i++) { const q = g.index ? g.index.getX(i) : i; for (const k of names) { const a = g.attributes[k], L = s.out[k]; if (k === 'position') { v.fromBufferAttribute(a, q).applyMatrix4(M); L.push(v.x, v.y, v.z); } else if (k === 'normal') { v.fromBufferAttribute(a, q).applyMatrix3(N3).normalize(); L.push(v.x, v.y, v.z); } else for (let c = 0; c < a.itemSize; c++) L.push(a.getComponent(q, c)); } } } gone.push(o);
  });
  for (const s of sets.values()) { const g = new THREE.BufferGeometry(); for (const k of s.names) g.setAttribute(k, new THREE.Float32BufferAttribute(s.out[k], s.size[k])); const m = new THREE.Mesh(g, s.mat); m.castShadow = s.o.castShadow; m.receiveShadow = s.o.receiveShadow; m.renderOrder = s.o.renderOrder; group.add(m); }
  for (const o of gone) { o.removeFromParent(); o.geometry.dispose(); } return sets.size;
}
/** Puts a short list of the largest triangles behind the full list of a geometry. Returns [all, few] as counts. share: how much of the surface the short list has to cover. */
export function shortList(g, share = 0.9, most = 60) {
  const P = g.attributes.position, n = g.index ? g.index.count : P.count, I = Array.from({ length: n }, (_, i) => (g.index ? g.index.getX(i) : i)), A = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); let all = 0; for (let i = 0; i < n; i += 3) { a.fromBufferAttribute(P, I[i]); b.fromBufferAttribute(P, I[i + 1]).sub(a); c.fromBufferAttribute(P, I[i + 2]).sub(a); const s = b.cross(c).length(); all += s; A.push([s, i]); } A.sort((x, y) => y[0] - x[0]); let sum = 0; const few = []; for (const [s, i] of A) { if (sum > share * all || few.length >= most * 3) break; sum += s; few.push(I[i], I[i + 1], I[i + 2]); }
  g.setIndex([...I, ...few]); g.setDrawRange(0, n); return [n, few.length];
}
/** The short list in the shadow map, and in the picture as well when low(true) is called. */
export function leanMesh(mesh, [all, few]) {
  const g = mesh.geometry; let main = [0, all]; mesh.onBeforeShadow = () => g.setDrawRange(all, few); mesh.onAfterShadow = () => g.setDrawRange(...main); return { low(on) { main = on ? [all, few] : [0, all]; g.setDrawRange(...main); } };
}
