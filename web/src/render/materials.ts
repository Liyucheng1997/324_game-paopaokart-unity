import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise2 } from '../core/math.ts';

export const shared = { uTime: { value: 0 }, uWind: { value: 1 }, uSnow: { value: 0 }, uWet: { value: 0 }, uNight: { value: 0 }, uDetail: { value: null as THREE.Texture | null } };

// ---------------------------------------------------------------- fog: distance + sun in-scatter, patched into every lit material
THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG\n varying vec3 vFogV;\n#endif`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG\n vFogV = mvPosition.xyz;\n#endif`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor; varying vec3 vFogV;\n #ifdef FOG_EXP2\n uniform float fogDensity;\n #else\n uniform float fogNear; uniform float fogFar;\n #endif\n#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  float fogD = length(vFogV);
  #ifdef FOG_EXP2
  float fogF = 1.0 - exp(-pow(fogD * fogDensity, 1.35));
  #else
  float fogF = smoothstep(fogNear, fogFar, fogD);
  #endif
  vec3 fogC = fogColor;
  #ifdef USE_LIGHTS_FOG
  #if NUM_DIR_LIGHTS > 0
  float fogS = max(dot(vFogV / max(fogD, 1e-3), directionalLights[0].direction), 0.0);
  fogC += directionalLights[0].color * (0.05 * pow(fogS, 3.0) + 0.10 * pow(fogS, 12.0));
  #endif
  #endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogC, fogF);
#endif`;

/** tileable detail: r = broad fbm, g = fine grain, ba = grain normal */
export function detailTexture() {
  if (shared.uDetail.value) return shared.uDetail.value;
  const S = 512, h = new Float32Array(S * S), d = new Uint8Array(S * S * 4);
  const tn = (x: number, y: number, p: number, s: number) => { const f = (a: number, b: number) => noise2(((a % p) + p) % p, ((b % p) + p) % p, s); const x0 = Math.floor(x), y0 = Math.floor(y); let u = x - x0, v = y - y0; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); return (f(x0, y0) * (1 - u) + f(x0 + 1, y0) * u) * (1 - v) + (f(x0, y0 + 1) * (1 - u) + f(x0 + 1, y0 + 1) * u) * v; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x; h[i] = tn(x / 4, y / 4, S / 4, 5) * 0.55 + tn(x / 2, y / 2, S / 2, 9) * 0.45; let f = 0, a = 0.5, q = 8; for (let o = 0; o < 4; o++) { f += tn(x / S * q, y / S * q, q, 21 + o) * a; a *= 0.5; q *= 2; } d[i * 4] = Math.min(255, f / 0.9375 * 255); d[i * 4 + 1] = h[i] * 255; }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, r = y * S + ((x + 1) % S), u = ((y + 1) % S) * S + x; d[i * 4 + 2] = Math.max(0, Math.min(255, 128 + (h[i] - h[r]) * 220)); d[i * 4 + 3] = Math.max(0, Math.min(255, 128 + (h[i] - h[u]) * 220)); }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  return (shared.uDetail.value = t);
}

export function patch(m: THREE.Material, key: string, fn: (s: THREE.WebGLProgramParametersWithUniforms) => void) {
  if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) m.defines = { ...(m.defines || {}), USE_LIGHTS_FOG: 1 };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, shared); fn(s); };
  m.customProgramCacheKey = () => key; return m;
}

// ---------------------------------------------------------------- model materials
/** One material draws a whole model: albedo in vertex colour, (rough, metal, emissive, paint slot) in aM. */
function modelShader(s: THREE.WebGLProgramParametersWithUniforms, coat: boolean) {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aM; varying vec4 vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vM = aM;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vM; uniform vec3 uPaint, uPaint2; uniform float uTail, uGlow, uFlash, uFade;`).replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n#ifdef PAINTED\n if (uFade < .995 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) > uFade) discard;\n#endif')
    .replace('#include <color_fragment>', `#include <color_fragment>
      int slot = int(vM.w * 4.0 + 0.5);
      #ifdef PAINTED
      if (slot == 1) diffuseColor.rgb *= uPaint; else if (slot == 2) diffuseColor.rgb *= uPaint2;
      #endif`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vM.y;')
    .replace('#include <emissivemap_fragment>', `#ifdef PAINTED
      float em = vM.z * (slot == 3 ? uTail : uGlow); totalEmissiveRadiance = diffuseColor.rgb * em * 6.0 + vec3(1.0, .95, .8) * uFlash;
      #else
      totalEmissiveRadiance = diffuseColor.rgb * vM.z * uGlow * 6.0;
      #endif`);
  if (coat) s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.clearcoat *= (slot == 1 || slot == 2) ? 1.0 : 0.0;');
}
export interface PaintUniforms { uPaint: { value: THREE.Color }; uPaint2: { value: THREE.Color }; uTail: { value: number }; uGlow: { value: number }; uFlash: { value: number }; uFade: { value: number }; }
export function paintMaterial(c1: THREE.Color, c2: THREE.Color): THREE.MeshPhysicalMaterial & { u: PaintUniforms } {
  const m: any = new THREE.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1 });
  m.defines = { ...m.defines, PAINTED: 1 }; m.u = { uPaint: { value: c1 }, uPaint2: { value: c2 }, uTail: { value: 0.5 }, uGlow: { value: 0.8 }, uFlash: { value: 0 }, uFade: { value: 1 } };
  patch(m, 'paint', s => { Object.assign(s.uniforms, m.u); modelShader(s, true); }); return m;
}
let propMat: THREE.MeshStandardMaterial | null = null; export const propGlow = { value: 0.25 };
export function propMaterial() {
  if (propMat) return propMat; propMat = new THREE.MeshStandardMaterial({ vertexColors: true });
  patch(propMat, 'prop', s => {
    s.uniforms.uGlow = propGlow; s.uniforms.uTail = { value: 1 }; s.uniforms.uFlash = { value: 0 }; s.uniforms.uFade = { value: 1 }; modelShader(s, false);
  }); return propMat;
}
export const glassMaterial = new THREE.MeshPhysicalMaterial({ color: 0x0c1a28, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.55, envMapIntensity: 1.6 });
patch(glassMaterial, 'glass', () => {});

// ---------------------------------------------------------------- foliage
export function foliageMaterial(map: THREE.Texture, kind: 'leaf' | 'needle') {
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.75, envMapIntensity: 0.55 }); m.alphaToCoverage = true;
  patch(m, 'foliage' + kind, s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime, uWind; varying vec3 vWN; varying float vH;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 iw = vec3(0.0);
        #ifdef USE_INSTANCING
          iw = instanceMatrix[3].xyz; vWN = normalize(mat3(instanceMatrix) * objectNormal);
        #else
          vWN = objectNormal;
        #endif
        vH = position.y; float wA = uWind * (0.012 + 0.018 * max(position.y, 0.0) * 0.35);
        float wP = uTime * 1.5 + iw.x * 0.12 + iw.z * 0.09;
        transformed.x += (sin(wP) + 0.5 * sin(wP * 2.3 + position.z * 1.7)) * wA * 2.2; transformed.z += cos(wP * 0.8 + position.x) * wA * 1.6;
        transformed += objectNormal * sin(uTime * 3.4 + position.x * 5.0 + position.y * 4.0 + iw.x) * 0.025 * uWind;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSnow; varying vec3 vWN; varying float vH;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        #ifdef USE_COLOR
        float fAO = vColor.r;
        #endif
        float sn = uSnow * smoothstep(0.38, 0.62, normalize(vWN).y * 0.62 + (diffuseColor.g - 0.12) * 1.1 + ${kind === 'needle' ? '0.18' : '0.05'} * fAO); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.92, 1.0), sn * 0.93);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        float back = pow(max(dot(-directionalLights[0].direction, -normalize(vViewPosition) * -1.0), 0.0), 2.0);
        reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * 0.10 * (0.4 + back) * vec3(1.15, 1.1, 0.5);
        #endif`);
  });
  return m;
}

// ---------------------------------------------------------------- GLB -> single-draw geometries
export interface Part { name: string; solid?: THREE.BufferGeometry; glass?: THREE.BufferGeometry; face?: THREE.BufferGeometry; leaf?: THREE.BufferGeometry; needle?: THREE.BufferGeometry; matrix: THREE.Matrix4; }
export type Model = Record<string, Part>;
const EM: Record<string, number> = { Head: 0.9, Tail: 0.8, Glow: 0.9, Window: 0.55, Ice: 0.03 };
const SLOT: Record<string, number> = { Paint: 1, Paint2: 2, Tail: 3 };

function flat(meshes: THREE.Mesh[], keepUV: boolean) {
  const gs = meshes.map(me => {
    const g = me.geometry as THREE.BufferGeometry, mt = me.material as THREE.MeshStandardMaterial, n = g.attributes.position.count, o = new THREE.BufferGeometry();
    const f32 = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, k: number) => { const r = new Float32Array(n * k); for (let i = 0; i < n; i++) { r[i * k] = a.getX(i); r[i * k + 1] = a.getY(i); if (k > 2) r[i * k + 2] = a.getZ(i); } return new THREE.BufferAttribute(r, k); };
    o.setAttribute('position', f32(g.attributes.position, 3)); o.setAttribute('normal', f32(g.attributes.normal, 3)); if (keepUV && g.attributes.uv) o.setAttribute('uv', f32(g.attributes.uv, 2));
    const col = new Uint8Array(n * 4), am = new Uint8Array(n * 4), src = g.attributes.color, slot = SLOT[mt.name] || 0, em = EM[mt.name] || 0, c = slot === 1 || slot === 2 ? new THREE.Color(1, 1, 1) : mt.color, enc = (x: number) => Math.round(255 * Math.sqrt(Math.min(1, x)));
    const f = keepUV ? new THREE.Color(1, 1, 1) : c;
    for (let i = 0; i < n; i++) { const a = src ? src.getX(i) : 1; col[i * 4] = enc(f.r * a); col[i * 4 + 1] = enc(f.g * a); col[i * 4 + 2] = enc(f.b * a); col[i * 4 + 3] = 255; am[i * 4] = mt.roughness * 255; am[i * 4 + 1] = mt.metalness * 255; am[i * 4 + 2] = em * 255; am[i * 4 + 3] = slot / 4 * 255 + 0.5; }
    // sqrt-encoded to keep dark albedo precise in 8 bits; decoded in the vertex stage
    const dec = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) dec[i * 3 + k] = (col[i * 4 + k] / 255) ** 2;
    o.setAttribute('color', new THREE.BufferAttribute(dec, 3)); o.setAttribute('aM', new THREE.BufferAttribute(am, 4, true)); o.setIndex(g.index); return o;
  });
  return gs.length === 1 ? gs[0] : mergeGeometries(gs, false)!;
}
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); const cache = new Map<string, Promise<Model>>();
export function loadModel(name: string): Promise<Model> {
  let p = cache.get(name);
  if (!p) cache.set(name, p = loader.loadAsync(`./models/${name}.glb`).then(g => {
    const out: Model = {};
    for (const ch of g.scene.children) {
      const ms: Record<string, THREE.Mesh[]> = { solid: [], glass: [], face: [], leaf: [], needle: [] };
      ch.traverse(o => { if ((o as THREE.Mesh).isMesh) { const n = ((o as THREE.Mesh).material as THREE.Material).name; ms[n === 'Glass' ? 'glass' : n === 'Face' ? 'face' : n === 'Leaf' ? 'leaf' : n === 'Needle' ? 'needle' : 'solid'].push(o as THREE.Mesh); } });
      ch.updateMatrix(); const part: any = { name: ch.name, matrix: ch.matrix.clone() };
      for (const k in ms) if (ms[k].length) part[k] = flat(ms[k], k === 'face' || k === 'leaf' || k === 'needle');
      out[ch.name] = part;
    }
    return out;
  }));
  return p;
}
const texL = new THREE.TextureLoader();
export function tex(name: string, srgb = true) { const t = texL.load(`./tex/${name}`); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
