// Textures and the shared surface material.
import * as THREE from 'three';
import { dusty } from './dust.js';
import concrete from '../../assets/concrete.webp'; import concreteOld from '../../assets/concrete_old.webp'; import concreteN from '../../assets/concrete_n.webp'; import aggregate from '../../assets/aggregate.webp'; import aggregateN from '../../assets/aggregate_n.webp';
import asphalt from '../../assets/asphalt.webp'; import asphaltN from '../../assets/asphalt_n.webp'; import paving from '../../assets/paving.webp'; import pavingN from '../../assets/paving_n.webp'; import grass from '../../assets/grass.webp'; import bark from '../../assets/bark.webp'; import barkN from '../../assets/bark_n.webp';
import carpet from '../../assets/carpet.webp'; import woodfloor from '../../assets/woodfloor.webp'; import wood from '../../assets/wood.webp'; import plaster from '../../assets/plaster.webp'; import fabric from '../../assets/fabric.webp'; import leaves from '../../assets/leaves.webp'; import cracks from '../../assets/cracks.webp'; import sky from '../../assets/sky.webp';
import envB64 from '../../assets/env.bin';

const URLS = { concrete, concreteOld, concreteN, aggregate, aggregateN, asphalt, asphaltN, paving, pavingN, grass, bark, barkN, carpet, woodfloor, wood, plaster, fabric, leaves, cracks, sky };
const LINEAR = new Set(['concreteN', 'aggregateN', 'asphaltN', 'pavingN', 'barkN', 'cracks']);
export const TEX = {};
export async function loadTextures(onProgress) {
  const names = Object.keys(URLS); let done = 0;
  await Promise.all(names.map(async (n) => {
    const img = new Image(); img.src = URLS[n]; await img.decode();
    const t = new THREE.Texture(img); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = LINEAR.has(n) ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true; TEX[n] = t; onProgress?.(++done / names.length);
  }));
}
export function skyEnvironment(renderer) {
  const rgbe = envB64, w = 128, h = 64, px = new Uint16Array(w * h * 4), one = THREE.DataUtils.toHalfFloat(1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = ((h - 1 - y) * w + x) * 4, d = (y * w + x) * 4, e = 2 ** (rgbe[s + 3] - 128 - 8); const l = 0.25 * rgbe[s] + 0.6 * rgbe[s + 1] + 0.15 * rgbe[s + 2]; /* light from a hazy sky: shade is grey, not blue */ for (let k = 0; k < 3; k++) px[d + k] = THREE.DataUtils.toHalfFloat((rgbe[s + k] + (l * [1.03, 1, 0.95][k] - rgbe[s + k]) * 0.62) * e); px[d + 3] = one; }
  const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat, THREE.HalfFloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true;
  const g = new THREE.PMREMGenerator(renderer), env = g.fromEquirectangular(t).texture; t.dispose(); g.dispose(); return env;
}

export const shared = { uCut: { value: 0 }, uTime: { value: 0 }, uDust: { value: 0 } };

/**
 * One material for almost everything man-made. Textures are mapped in object space (metres), so parts keep
 * their surface when they deform or turn into debris.
 * damage: instances carry aDmg = (bending, shear, crushing, seed), 0-1, straight from the solver.
 */
export function surfaceMaterial({ instanced = false, damage = false, old = false, transparent = false, opacity = 1, side = THREE.FrontSide, envMapIntensity = 1, sway = false, most = 0.82 } = {}) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, transparent, opacity, side, envMapIntensity });
  const U = { tConcrete: { value: old ? TEX.concreteOld : TEX.concrete }, tConcreteN: { value: TEX.concreteN }, tAgg: { value: TEX.aggregate }, tCrack: { value: TEX.cracks }, tWood: { value: TEX.wood }, tFabric: { value: TEX.fabric }, tCarpet: { value: TEX.carpet }, tPlaster: { value: TEX.plaster }, uCut: shared.uCut };
  m.defines = { ...(instanced ? { INST: 1 } : {}), ...(damage ? { DAMAGE: 1 } : {}), ...(sway ? { SWAY: 1 } : {}) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute float surf; varying float vSurf; varying vec3 vObj; varying vec3 vObjN;
      #ifdef DAMAGE
      attribute vec4 aDmg; varying vec4 vDmg;
      #endif
      #ifdef SWAY
      attribute vec3 aSway;
      #endif`).replace('#include <begin_vertex>', `#include <begin_vertex>
      vSurf = surf; vObjN = normal; vObj = position;
      #if defined(INST) && defined(USE_INSTANCING)
      vObj *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vObj += fract(instanceMatrix[3].xyz * vec3(0.137, 0.0, 0.219)) * 3.0;
      #endif
      #ifdef DAMAGE
      vDmg = aDmg;
      #endif
      #ifdef SWAY
      { float b = position.y / aSway.z; transformed.xz += aSway.xy * b * b; }
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D tConcrete, tConcreteN, tAgg, tCrack, tWood, tFabric, tCarpet, tPlaster; uniform float uCut;
      varying float vSurf; varying vec3 vObj; varying vec3 vObjN;
      #ifdef DAMAGE
      varying vec4 vDmg;
      #endif
      vec2 objUV() { vec3 a = abs(vObjN); return a.y > 0.62 ? vObj.xz : a.x > a.z ? vObj.zy : vObj.xy; }
      vec3 damageColor(float d) { // muted ramp: grey-blue, ochre, orange, dark red
        vec3 a = vec3(0.13, 0.19, 0.24), b = vec3(0.72, 0.46, 0.05), c = vec3(0.70, 0.15, 0.02), e = vec3(0.28, 0.01, 0.01);
        return d < 0.35 ? mix(a, b, d / 0.35) : d < 0.7 ? mix(b, c, (d - 0.35) / 0.35) : mix(c, e, (d - 0.7) / 0.3);
      }`).replace('#include <color_fragment>', `#include <color_fragment>
      vec2 ouv = objUV(); float surfRough = 0.9, surfMetal = 0.0, emit = 0.0; int sc = int(vSurf + 0.5);
      if (sc == 1 || sc == 10) { vec3 t = texture2D(tConcrete, ouv * 0.23).rgb; float lum = dot(t, vec3(0.333)); diffuseColor.rgb *= 0.35 + 0.98 * t / 0.72 * 0.72 + (lum - 0.7) * 0.5; surfRough = 0.88; }
      else if (sc == 2) { diffuseColor.rgb *= texture2D(tWood, ouv.yx * 0.7).rgb * 3.2; surfRough = 0.55; }
      else if (sc == 3) { diffuseColor.rgb *= 0.3 + texture2D(tFabric, ouv * 1.7).rgb * 0.95; surfRough = 0.97; }
      else if (sc == 9) { diffuseColor.rgb *= 0.35 + texture2D(tCarpet, ouv * 0.9).rgb * 4.5; surfRough = 1.0; }
      else if (sc == 4) { surfRough = 0.38; surfMetal = 0.75; }
      else if (sc == 5) { surfRough = 0.16; }
      else if (sc == 6) { vec3 t = texture2D(tPlaster, ouv * 0.31).rgb; diffuseColor.rgb *= t / 0.74; float g = texture2D(tCrack, ouv * 0.045).b; diffuseColor.rgb *= 0.86 + 0.2 * g; surfRough = 0.93; }
      else if (sc == 7) { surfRough = 0.6; }
      else if (sc == 8) { emit = 1.0; }
      #ifdef DAMAGE
      { float flex = vDmg.x, shear = vDmg.y, crush = vDmg.z; vec2 k = ouv * 0.42 + vDmg.w * vec2(7.31, 3.17);
        vec3 cm = texture2D(tCrack, k).rgb, cf = texture2D(tCrack, k * 2.7 + 0.4).rgb;
        float d = max(flex, shear * 0.55);
        float w = 1.0 - d * 0.52, line = d > 0.03 ? smoothstep(w, w + 0.07, cm.r) : 0.0; line = max(line, d > 0.45 ? smoothstep(1.40 - d * 0.75, 1.47 - d * 0.75, cf.r) * 0.6 : 0.0);
        // diagonal shear cracks, both ways because the load reverses
        if (shear > 0.12 && abs(vObjN.y) < 0.5) { float j = (cf.b - 0.5) * 0.35 + (cm.b - 0.5) * 0.5; for (int i = 0; i < 2; i++) { float q = (i == 0 ? ouv.x + ouv.y : ouv.x - ouv.y) * 0.75 + j + vDmg.w; float a = abs(fract(q) - 0.5); line = max(line, (1.0 - smoothstep(0.002 + shear * 0.006, 0.006 + shear * 0.012, a)) * smoothstep(0.3, 0.6, shear) * smoothstep(0.2, 0.45, cf.g + shear * 0.4)); } }
        float sp = max(crush, max(0.0, shear - 0.72) * 1.6), spall = sp > 0.02 ? smoothstep(1.02 - sp, 1.06 - sp, cm.g * 0.75 + cf.g * 0.25) : 0.0;
        vec3 agg = mix(vec3(0.47, 0.45, 0.42), texture2D(tAgg, ouv * 1.9).rgb, 0.55) * (0.72 + 0.5 * cf.b); diffuseColor.rgb = mix(diffuseColor.rgb, agg, spall); 
        float edge = sp > 0.02 ? smoothstep(0.98 - sp, 1.02 - sp, cm.g * 0.75 + cf.g * 0.25) * (1.0 - spall) : 0.0;
        diffuseColor.rgb *= 1.0 - 0.74 * line * (1.0 - spall) - 0.28 * edge; surfRough = mix(surfRough, 1.0, max(line, spall));
        if (uCut > 0.5) { float t = max(max(flex, shear), crush); diffuseColor.rgb = mix(damageColor(clamp(t, 0.0, 1.0)), diffuseColor.rgb, 0.18) * (1.0 - 0.5 * line); surfRough = 0.8; }
      }
      #endif`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = surfRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = surfMetal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * emit * 1.6;');
  };
  m.customProgramCacheKey = () => `surf-${instanced}-${damage}-${sway}`;
  return transparent ? m : dusty(m, 0.22, most);
}

/** Depth material that follows the same bending as swaying things. */
export function swayDepth() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aSway;').replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float b = position.y / aSway.z; transformed.xz += aSway.xy * b * b; }'); };
  return m;
}
