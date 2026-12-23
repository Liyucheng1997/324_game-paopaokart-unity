import * as THREE from 'three';
import { Rng, clamp, clamp01, fbm2, invLerp, lerp, mod, noise2, smooth } from '../core/math.ts';
import { Track, CURB } from './track.ts';
import { detailTexture, foliageMaterial, loadModel, patch, propMaterial, shared, tex } from '../render/materials.ts';
import type { Model, Part } from '../render/materials.ts';
import { THEMES } from '../render/sky.ts';
import { glowTex } from '../render/kartview.ts';

const V = THREE.Vector3;
export const FONT = '"Smiley Sans Oblique","Smiley Sans","Noto Sans SC","Microsoft YaHei",sans-serif';
export function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** strips with baked colour + surface params, rendered by the shared prop material */
class Strip {
  p: number[] = []; n: number[] = []; c: number[] = []; m: number[] = []; ix: number[] = [];
  v(p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color, r = 0.8, me = 0, e = 0) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.c.push(c.r, c.g, c.b); this.m.push(r, me, e, 0); return this.p.length / 3 - 1; }
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, col: THREE.Color, r = 0.8, me = 0, e = 0) { const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize(); const i = this.v(a, n, col, r, me, e); this.v(b, n, col, r, me, e); this.v(c, n, col, r, me, e); this.v(d, n, col, r, me, e); this.ix.push(i, i + 1, i + 2, i, i + 2, i + 3); }
  /** sweep of open profiles, normals from geometry */
  sweep(rings: THREE.Vector3[][], col: (i: number, j: number, p: THREE.Vector3) => THREE.Color, r = 0.8, flip = false, e: (i: number, j: number) => number = () => 0) {
    const b = this.p.length / 3, m = rings[0].length, L = rings.length;
    for (let i = 0; i < L; i++) for (let j = 0; j < m; j++) { const a = rings[Math.max(0, i - 1)][j], c = rings[Math.min(L - 1, i + 1)][j], d = rings[i][Math.max(0, j - 1)], f = rings[i][Math.min(m - 1, j + 1)]; const n = c.clone().sub(a).cross(f.clone().sub(d)).normalize(); if (flip) n.negate(); this.v(rings[i][j], n, col(i, j, rings[i][j]), r, 0, e(i, j)); }
    for (let i = 0; i < L - 1; i++) for (let j = 0; j < m - 1; j++) { const q = b + i * m + j; if (flip) this.ix.push(q, q + 1, q + m, q + 1, q + m + 1, q + m); else this.ix.push(q, q + m, q + 1, q + 1, q + m, q + m + 1); }
  }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aM', new THREE.Float32BufferAttribute(this.m, 4)); g.setIndex(this.ix); return g; }
}
const C = (h: number) => new THREE.Color(h);

class Near {
  t: Track; b = new Map<number, number[]>();
  constructor(t: Track) { this.t = t; for (let i = 0; i < t.n; i++) { const k = this.key(Math.floor(t.pos[i].x / 16), Math.floor(t.pos[i].z / 16)); (this.b.get(k) ?? this.b.set(k, []).get(k)!).push(i); } }
  key(x: number, z: number) { return (x + 500) * 1000 + z + 500; }
  q(x: number, z: number): [number, number] { const cx = Math.floor(x / 16), cz = Math.floor(z / 16); let bd = 1e9, bi = -1; for (let a = -4; a <= 4; a++) for (let c = -4; c <= 4; c++) { const l = this.b.get(this.key(cx + a, cz + c)); if (l) for (const i of l) { const p = this.t.pos[i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; bi = i; } } } return [bi < 0 ? 99 : Math.sqrt(bd), bi]; }
}

const GROUND = /* glsl */`
uniform sampler2D uDetail; uniform vec3 gA, gB, gC, gDirt, gRock; uniform float gSnow, gCity;
vec3 groundCol(vec2 p, float road){ float a = texture2D(uDetail, p * .0061).r, b = texture2D(uDetail, p * .031 + .3).r; vec3 g = mix(gA, gB, smoothstep(.36, .64, a)); g = mix(g, gC, smoothstep(.52, .74, b) * .55); g = mix(g, gDirt, smoothstep(.55, .35, b * .5 + road * .6) * .75 * step(road, .999)); return g; }`;

export interface Animated { update(dt: number, t: number, cam: THREE.Camera): void; }
export class World {
  g = new THREE.Group(); track: Track; near: Near; anim: Animated[] = []; ctr = new V(); ext = 0; lamps: THREE.Mesh[] = []; bulbs: THREE.MeshBasicMaterial[] = []; map!: HTMLCanvasElement; mapInfo = { x: 0, z: 0, s: 1 }; theme; private rng: Rng; private gu: any; quality: number;
  constructor(track: Track, quality: number) { this.track = track; this.near = new Near(track); this.theme = THEMES[track.def.theme]; this.rng = new Rng(track.def.seed); this.quality = quality;
    const b = new THREE.Box3().setFromPoints(track.pos); b.getCenter(this.ctr); this.ext = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2;
    const id = track.def.theme, k = (h: number) => ({ value: C(h) });
    this.gu = id === 'forest' ? { gA: k(0x4b8a26), gB: k(0x6fa634), gC: k(0x98b84a), gDirt: k(0x9b7a4c), gRock: k(0x8a8175) } : id === 'snow' ? { gA: k(0xdfe8f6), gB: k(0xc9d8ee), gC: k(0xf4f7ff), gDirt: k(0xb9c6da), gRock: k(0x6d7488) } : { gA: k(0x20222b), gB: k(0x292b36), gC: k(0x1a1b24), gDirt: k(0x343642), gRock: k(0x2a2a34) };
    this.gu.gSnow = { value: id === 'snow' ? 1 : 0 }; this.gu.gCity = { value: id === 'city' ? 1 : 0 }; }
  get id() { return this.track.def.theme; }
  viaduct(i: number) { return this.id === 'city' && this.track.pos[mod(i, this.track.n)].y > 3.2; }
  add(g: THREE.BufferGeometry, m: THREE.Material, cast = true, recv = true) { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = recv; this.g.add(o); return o; }

  async build(progress: (p: number) => void) {
    detailTexture(); const [nature, rocks, houses, props, city] = await Promise.all(['nature', 'rocks', 'houses', 'track', 'city'].map(loadModel)); progress(0.3);
    this.road(); this.terrain(); progress(0.45); await tick();
    if (this.track.lake) this.lake(); this.tunnels(); this.ramps(); this.pads(); progress(0.55); await tick();
    this.walls(props); this.start(props); this.furniture(props, houses); progress(0.7); await tick();
    if (this.id === 'city') this.cityscape(city, props); else this.scatter(nature, rocks, houses, props); progress(0.85); await tick();
    if (this.id !== 'city') this.grass(); this.weather(); this.minimap(); progress(1); return this;
  }

  height(x: number, z: number, d?: number, idx?: number) {
    const T = this.track, s = T.def.seed; if (d === undefined) [d, idx] = this.near.q(x, z);
    const dc = Math.hypot(x - this.ctr.x, z - this.ctr.z); let nat: number;
    if (this.id === 'city') nat = -0.55;
    else nat = (fbm2(x / 150 + 3, z / 150 + 7, 4, s) - 0.5) * 24 + (fbm2(x / 40, z / 40, 3, s + 5) - 0.5) * 5 + 1.5 + smooth(this.ext + 20, this.ext + 190, dc) * 34;
    let h = nat;
    if (idx! >= 0 && !this.viaduct(idx!)) { const e = T.pos[idx!].y - Math.abs(T.right[idx!].y) * (T.wall + 1) - 0.5, w = smooth(T.wall + 1.8, T.half + 38, d); h = lerp(e, nat, nat < e ? Math.min(1, w * 1.35) : w); }
    if (T.lake) { const dl = Math.hypot(x - T.lake.x, z - T.lake.z); h = lerp(h, T.lake.y - 3, 1 - smooth(T.lake.r * 0.55, T.lake.r + 11, dl)); }
    return h;
  }

  // ---------------------------------------------------------------- road
  private road() {
    const T = this.track, n = T.n, P: number[] = [], N: number[] = [], A: number[] = [], ix: number[] = [], H = T.half, W = T.wall;
    const cols: [number, number, number][] = [[-W - 0.9, -0.05, 2], [-H - CURB, 0, 2], [-H - CURB, 0.0, 1], [-H - CURB * 0.8, 0.075, 1], [-H - CURB * 0.25, 0.075, 1], [-H, 0.0, 1], [-H, 0, 0], [-H / 2, 0, 0], [0, 0, 0], [H / 2, 0, 0], [H, 0, 0], [H, 0.0, 1], [H + CURB * 0.25, 0.075, 1], [H + CURB * 0.8, 0.075, 1], [H + CURB, 0.0, 1], [H + CURB, 0, 2], [W + 0.9, -0.05, 2]];
    const q = new V();
    for (let i = 0; i <= n; i++) { const u = T.up[i % n], hard = T.bridge[i % n] || T.tunnel[i % n] || this.viaduct(i) || this.id === 'city'; for (const [x, y, k] of cols) { T.point(i, x, y, q); P.push(q.x, q.y, q.z); N.push(u.x, u.y, u.z); A.push(x, i * T.ds, k === 2 && hard ? 3 : k, T.line[i % n]); } }
    const m = cols.length; for (let i = 0; i < n; i++) for (let j = 0; j < m - 1; j++) { if (cols[j][2] !== cols[j + 1][2]) continue; const a = i * m + j; ix.push(a, a + 1, a + m, a + 1, a + m + 1, a + m); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(A, 4)); g.setIndex(ix); g.computeBoundingSphere();
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, envMapIntensity: 1 }), th = this.id, cA = C(th === 'snow' ? 0x1f63d8 : th === 'city' ? 0x12c4ff : 0xd8231c), gu = this.gu;
    const asphalt = C(th === 'snow' ? 0x4d5466 : th === 'city' ? 0x24262f : 0x484a50), len = T.length;
    patch(mat, 'road' + th, s => { Object.assign(s.uniforms, gu, { cAs: { value: asphalt }, cA: { value: cA }, uH: { value: H }, uLen: { value: len } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aR; varying vec4 vR; varying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vR = aR; vWP = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vR; varying vec3 vWP; uniform vec3 cAs, cA; uniform float uH, uLen, uWet, uSnow, uTime; ${GROUND}
        float band(float x, float c, float w){ float f = fwidth(x) + 1e-4; return 1. - smoothstep(w - f * .5, w + f, abs(x - c)); }`)
        .replace('#include <color_fragment>', `float lat = vR.x, S = vR.y; vec4 dA = texture2D(uDetail, vWP.xz * .37), dB = texture2D(uDetail, vWP.xz * .052), dC = texture2D(uDetail, vWP.xz * .011 + .5); float far = clamp(1. - length(vViewPosition) / 60., 0., 1.); float rR = .84, bump = 1.; float glow = 0.; vec3 glowC = vec3(0.);
          vec3 col; float kd = vR.z;
          if (kd < .5) {
            col = cAs * (.82 + dB.r * .36) * (1. + (dA.g - .5) * .5 * (far * .8 + .2)); col *= 1. - .3 * exp(-pow((lat - vR.w) / 1.7, 2.)) * smoothstep(.35, .6, dC.r + .1); col *= mix(1., .86, smoothstep(.6, .64, dC.r) );
            float ln = band(abs(lat), uH - .42, .11); float dash = band(lat, 0., .085) * step(fract(S / 9.), .42); float wear = smoothstep(.25, .5, dA.r * .6 + dB.g * .5); float paint = max(ln, dash) * wear;
            col = mix(col, vec3(.82, .82, .8), paint * .92); rR = mix(rR, .55, paint);
            float sd = S > uLen * .5 ? S - uLen : S; if (abs(sd) < 1.5 && abs(lat) < uH) { vec2 ck = floor(vec2(lat, sd) / .75); col = mix(vec3(.03), vec3(.85), mod(ck.x + ck.y, 2.)); rR = .5; bump = .3; }
            for (int k = 0; k < 6; k++) { float bk = 5. + floor(float(k) / 2.) * 6.4 + mod(float(k), 2.) * 3.2; float lx = mod(float(k), 2.) < .5 ? -3. : 3.; float gx = abs(lat - lx), gz = sd + bk; if (gx < 1.25 && gz > -4.6 && gz < .1) { float b = max(max(band(gz, 0., .09), band(gx, 1.12, .09) * step(gz, 0.) * step(-1.6, gz)), 0.); col = mix(col, vec3(.85), b); } }
            col = mix(col, vec3(.8, .86, .95), uSnow * smoothstep(.5, .85, dB.r * .55 + dC.r * .35 + smoothstep(uH - 3., uH, abs(lat)) * .42) * .75);
            float pud = uWet * smoothstep(.47, .58, dC.r * .6 + dB.r * .42); rR = mix(rR, mix(.42, .035, pud), uWet); bump *= 1. - pud * .97; col *= 1. - uWet * .35;
          } else if (kd < 1.5) {
            float st = step(.5, fract(S / 3.2)); col = mix(vec3(.86), cA, st) * (.75 + dA.r * .4); col *= .9 + .1 * dB.g; rR = .55; if (uWet > .5) { glow = st * .9; glowC = cA; rR = .2; }
          } else if (kd < 2.5) { float rd = clamp((abs(lat) - uH - 1.) / 2.6, 0., 1.); col = groundCol(vWP.xz, rd * .8) * (.72 + dA.g * .55); rR = .95; }
          else { col = vec3(.4, .4, .41) * (.7 + dB.r * .4) * (.9 + dA.g * .2) * (1. - .75 * uWet); float j = band(fract(S / 4.), .0, .012); col *= 1. - j * .5; rR = mix(.85, .3, uWet); }
          diffuseColor.rgb = col;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(rR + (dA.g - .5) * .12, .03, 1.);')
        .replace('#include <normal_fragment_maps>', `vec2 nn = (dA.ba - .5) * .9 * bump * far + (texture2D(uDetail, vWP.xz * .11).ba - .5) * .35 * bump; normal = normalize(normal + (viewMatrix * vec4(nn.x, 0., nn.y, 0.)).xyz);`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = glowC * glow;'); });
    this.add(g, mat, false);
    // outside skirts / viaduct deck
    const st = new Strip(), cc = C(this.id === 'city' ? 0x3a3d4a : 0x8d8578), dk = cc.clone().multiplyScalar(0.55); let run: number[] = [];
    const flush = () => { if (run.length > 1) for (const sd of [-1, 1]) { const rings = run.map(i => { const a = T.point(i, sd * (W + 0.9), -0.05), b = T.point(i, sd * (W + 0.9), -1.5), c = T.point(i, sd * (W - 2.5), -2.3), d = T.point(i, 0, -2.4); return [a, b, b.clone(), c, d]; }); st.sweep(rings, (_i, j) => (j < 2 ? cc : dk), 0.85, sd > 0); if (this.id === 'city') { const gl = C(0xff2f9a); for (let k = 0; k < run.length - 1; k++) { const a = T.point(run[k], sd * (W + 0.94), -0.7), b = T.point(run[k + 1], sd * (W + 0.94), -0.7), up = new V(0, 0.12, 0); const q4: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] = sd < 0 ? [a, b, b.clone().add(up), a.clone().add(up)] : [b, a, a.clone().add(up), b.clone().add(up)]; st.quad(...q4, gl, 0.4, 0, 0.9); st.quad(q4[1], q4[0], q4[3], q4[2], gl, 0.4, 0, 0.9); } } } run = []; };
    for (let i = 0; i <= n; i++) { if (T.bridge[i % n] || this.viaduct(i)) { if (i % 2 === 0 || !T.bridge[(i + 1) % n]) run.push(i); if (i % 24 === 0) { const base = T.lake && T.bridge[i % n] ? T.lake.y - 3.5 : -0.8; for (const sd of [-1, 1]) { const p = T.point(i, sd * (H - 1.5), -2.2); const ring = (y: number, r: number) => Array.from({ length: 13 }, (_, k) => new V(p.x + Math.cos(k / 12 * 6.2832) * r, y, p.z + Math.sin(k / 12 * 6.2832) * r)); st.sweep([ring(base, 1.25), ring(base + 0.6, 1.0), ring(p.y - 0.8, 1.0), ring(p.y + 0.1, 1.7)], () => cc, 0.85, true); } } } else flush(); } flush();
    // embankment skirts everywhere else keep the verge from floating over coarse terrain
    for (const sd of [-1, 1]) { const rings: THREE.Vector3[][] = []; for (let i = 0; i <= n; i += 2) { const on = !(T.bridge[i % n] || this.viaduct(i)); const a = T.point(i, sd * (W + 0.88), -0.06), b = a.clone().addScaledVector(T.flatRight[i % n], sd * (on ? 1.8 : 0)); b.y -= on ? 2.2 : 0; rings.push([a, b]); } const gc = this.id === 'forest' ? C(0x4a7a2a) : this.id === 'snow' ? C(0xdbe5f5) : C(0x23252e); st.sweep(rings, () => gc, 0.95, sd > 0); }
    if (st.ix.length) this.add(st.geo(), propMaterial());
  }

  // ---------------------------------------------------------------- terrain
  private terrain() {
    const T = this.track, cell = 3.6, R = this.ext + 175, m = Math.ceil(R * 2 / cell) + 1, x0 = this.ctr.x - R, z0 = this.ctr.z - R, H = new Float32Array(m * m), D = new Float32Array(m * m);
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const x = x0 + i * cell, z = z0 + j * cell, [d, k] = this.near.q(x, z); H[j * m + i] = this.height(x, z, d, k); D[j * m + i] = this.viaduct(k) ? 1 : clamp01((d - T.wall) / 26); }
    const g = new THREE.PlaneGeometry(1, 1, m - 1, m - 1), p = g.attributes.position as THREE.BufferAttribute, nr = g.attributes.normal as THREE.BufferAttribute; g.deleteAttribute('uv');
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const k = j * m + i; p.setXYZ(k, x0 + i * cell, H[k], z0 + j * cell); const a = H[j * m + Math.max(0, i - 1)], b = H[j * m + Math.min(m - 1, i + 1)], c = H[Math.max(0, j - 1) * m + i], d = H[Math.min(m - 1, j + 1) * m + i], v = new V(a - b, cell * 2, c - d).normalize(); nr.setXYZ(k, v.x, v.y, v.z); }
    g.setAttribute('aD', new THREE.BufferAttribute(D, 1)); const id = g.index!.array; for (let i = 0; i < id.length; i += 3) { const a = id[i]; id[i] = id[i + 1]; id[i + 1] = a; } g.computeBoundingSphere();
    // winding: x right, z down the array -> make the top face front
    { const a = new V().fromBufferAttribute(p, id[0]), b = new V().fromBufferAttribute(p, id[1]), c = new V().fromBufferAttribute(p, id[2]); if (b.sub(a).cross(c.sub(a)).y < 0) for (let i = 0; i < id.length; i += 3) { const q = id[i]; id[i] = id[i + 1]; id[i + 1] = q; } }
    const mat = this.groundMat(); this.add(g, mat, false);
    if (this.id === 'city') { const c = new THREE.CircleGeometry(1500, 48).rotateX(-Math.PI / 2); c.setAttribute('aD', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count).fill(1), 1)); const o = this.add(c, mat, false); o.position.set(this.ctr.x, -0.75, this.ctr.z); return; }
    // distant ridges
    const seg = 260, rows = 30, P: number[] = [], A: number[] = [], ix: number[] = [], s = T.def.seed;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, f = j / rows, r = lerp(R - 25, 1050, f * f * 0.75 + f * 0.25), x = Math.cos(a), z = Math.sin(a); const big = 0.45 + 0.9 * fbm2(x * 2.2 + 9, z * 2.2 + 9, 3, s + 40); let rg = 0, am = 1, q = 2.6; const wx = x * (1 + f * 1.3), wz = z * (1 + f * 1.3); for (let o = 0; o < 5; o++) { rg += (1 - Math.abs(noise2(wx * q + o * 7 + 20, wz * q + 20, s + o) * 2 - 1)) ** 1.6 * am; am *= 0.44; q *= 2.05; } const h = lerp(32, 20, f) + Math.sin(clamp01(f * 1.25) * Math.PI * 0.62) * rg * 104 * big * (this.id === 'snow' ? 1.25 : 1); P.push(this.ctr.x + x * r, h - (j === 0 ? 14 : 0), this.ctr.z + z * r); A.push(1); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = j * (seg + 1) + i, b = a + 1, c = a + seg + 1; ix.push(a, b, c, b, c + 1, c); }
    const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); mg.setAttribute('aD', new THREE.Float32BufferAttribute(A, 1)); mg.setIndex(ix); mg.computeVertexNormals(); this.add(mg, mat, false, false);
  }
  private groundMat() {
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.96, envMapIntensity: 0.9 }), gu = this.gu;
    return patch(mat, 'ground' + this.id, s => { Object.assign(s.uniforms, gu); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aD; varying float vDd; varying vec3 vWP, vGN;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vDd = aD; vWP = (modelMatrix * vec4(position, 1.)).xyz; vGN = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vDd; varying vec3 vWP, vGN; uniform float uWet; ${GROUND}`)
        .replace('#include <color_fragment>', `vec4 d1 = texture2D(uDetail, vWP.xz * .23), d2 = texture2D(uDetail, vWP.xz * .041), d3 = texture2D(uDetail, vWP.xy * .013 + vWP.zx * .009); float far = clamp(1. - length(vViewPosition) / 90., 0., 1.);
          vec3 c = groundCol(vWP.xz, .5 + vDd * .5) * (.74 + d1.g * .32 * far + .16 * (1. - far) + d2.r * .24); float up = normalize(vGN).y; float rk = smoothstep(.80, .66, up + (d2.r - .5) * .22); vec3 rock = gRock * (.55 + d3.r * .7 + d1.g * .2);
          if (gCity < .5) { c = mix(c, rock, rk); float alt = smoothstep(62., 100., vWP.y + (d3.r - .5) * 60. - (1. - up) * 34.); float hi = smoothstep(26., 60., vWP.y); c = mix(c, mix(c, rock * vec3(.85, 1., .8), .55), hi * (1. - gSnow)); c = mix(c, vec3(.88, .92, .98), alt * smoothstep(.45, .72, up)); }
          else { vec2 t = abs(fract(vWP.xz / 4.) - .5); c *= 1. - .35 * smoothstep(.488, .5, max(t.x, t.y)); }
          diffuseColor.rgb = c; float gR = gCity > .5 ? mix(.55, .07, smoothstep(.46, .6, d2.r * .6 + texture2D(uDetail, vWP.xz * .009).r * .42)) : mix(.96, .55, gSnow * .6);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gR;')
        .replace('#include <normal_fragment_maps>', `vec2 nn = (d1.ba - .5) * .8 * far + (d2.ba - .5) * mix(.5, 1.5, rk); if (gCity > .5) nn *= .12; normal = normalize(normal + (viewMatrix * vec4(nn.x, 0., nn.y, 0.)).xyz);`); });
  }
  private lake() {
    const L = this.track.lake!, g = new THREE.CircleGeometry(L.r + 16, 72).rotateX(-Math.PI / 2), ice = this.id === 'snow', m = new THREE.MeshPhysicalMaterial({ color: ice ? 0xa9d4ee : 0x0d5c78, roughness: ice ? 0.12 : 0.05, transparent: true, opacity: ice ? 0.96 : 0.86, envMapIntensity: 1.5 }), r = L.r;
    patch(m, 'lake' + this.id, s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec2 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vL = position.xz; vWP = (modelMatrix * vec4(position, 1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec2 vL; uniform sampler2D uDetail; uniform float uTime, uSnow;')
        .replace('#include <color_fragment>', `float sh = smoothstep(${(r * 0.72).toFixed(1)}, ${(r + 7).toFixed(1)}, length(vL)); vec3 c0 = diffuseColor.rgb; if (uSnow < .5) { diffuseColor.rgb = mix(c0, vec3(.12, .52, .5), sh); float fm = texture2D(uDetail, vWP.xz * .06 + uTime * .01).r; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.9), smoothstep(.75, 1., sh + (fm - .5) * .5 + sin(uTime * .9 + sh * 14.) * .05) * .7); } else { float cr = smoothstep(.03, .0, abs(texture2D(uDetail, vWP.xz * .018).r - .5)); diffuseColor.rgb = mix(c0, vec3(.95), cr * .8 + sh * .7); }`)
        .replace('#include <normal_fragment_maps>', `if (uSnow < .5) { vec2 w = texture2D(uDetail, vWP.xz * .020 + uTime * vec2(.012, .008)).ba + texture2D(uDetail, vWP.zx * .031 - uTime * vec2(.010, .013)).ba - 1.; normal = normalize(normal + (viewMatrix * vec4(w.x * .32, 0., w.y * .32, 0.)).xyz); }`); });
    const o = this.add(g, m, false); o.position.set(L.x, L.y, L.z); o.renderOrder = 2;
  }
  private tunnels() {
    const T = this.track, ice = this.id === 'snow', city = this.id === 'city';
    for (const [a0, b0] of T.def.tunnels) { const a = T.at(a0), b = T.at(b0), idx: number[] = []; for (let i = a; i < b; i += 2) idx.push(i); idx.push(b); const st = new Strip(), K = 20, ix = T.wall + 0.7, iy = 8.2, ox = ix + (city ? 1.2 : 11), oy = iy + (city ? 1.1 : 6.5);
      const arch = (i: number, w: number, h: number, y0: number, nz = 0) => Array.from({ length: K + 1 }, (_, k) => { const t = Math.PI * k / K, c = -Math.cos(t), s = Math.sin(t), e = 0.62, p = T.pos[i % T.n].clone().addScaledVector(T.flatRight[i % T.n], Math.sign(c) * Math.pow(Math.abs(c), e) * w); p.y += Math.pow(s, 0.8) * h + y0; if (nz) { const q = fbm2(i * 0.09 + k * 0.5, k * 0.45 + 3, 3, 5) - 0.45; p.y += q * nz * s; p.addScaledVector(T.flatRight[i % T.n], c * q * nz); } return p; });
      const wall = C(ice ? 0x7fb9e6 : city ? 0x2b2d3a : 0x8b8276), rk = C(ice ? 0xe8f0ff : 0x7b7468), gr = C(ice ? 0xf1f6ff : 0x5c9230);
      st.sweep(idx.map(i => arch(i, ix, iy, -0.4, ice ? 1.3 : 0)), (i, _j, p) => wall.clone().multiplyScalar(0.75 + 0.4 * noise2(p.x * 0.4, p.z * 0.4 + p.y * 0.5, 3) - (Math.floor(i / 3) % 2 && !ice ? 0.06 : 0)), ice ? 0.16 : 0.7, false, (_i, j) => (ice ? 0.03 : city ? 0.05 : 0.10 + 0.10 * Math.sin(Math.PI * j / K)));
      st.sweep(idx.map(i => arch(i, ox, oy, city ? -0.4 : -2.5, city ? 0 : 3.4)), (_i, j) => (city ? C(0x3a3d4c) : j > 3 && j < K - 3 ? gr : rk), 0.92, true);
      for (const [i, end] of [[a, 0], [b, 1]]) { const ri = arch(i, ix, iy, -0.4), ro = arch(i, ox, oy, city ? -0.4 : -2.5, city ? 0 : 3.4), fr = arch(i, ix + 1.1, iy + 1.0, -0.4), f = T.fwd[i % T.n].clone().multiplyScalar(end ? 0.7 : -0.7), sc = C(ice ? 0xbfe0ff : city ? 0x4b5066 : 0xb8ad9b);
        for (let k = 0; k < K; k++) { const q = (A: THREE.Vector3, B: THREE.Vector3, X: THREE.Vector3, D: THREE.Vector3, c: THREE.Color, e = 0) => (end ? st.quad(B, A, D, X, c, 0.8, 0, e) : st.quad(A, B, X, D, c, 0.8, 0, e)); { const m = [0, 0.35, 0.7, 1].map(t => [ri[k].clone().lerp(ro[k], t), ri[k + 1].clone().lerp(ro[k + 1], t)]); for (const [z, y] of m.entries()) for (const [w2, v] of y.entries()) if (z === 1 || z === 2) v.addScaledVector(f, (noise2((k + w2) * 0.9, z * 3.7, 7) - 0.15) * 3.2); for (let z = 0; z < 3; z++) q(m[z][0], m[z][1], m[z + 1][1], m[z + 1][0], rk.clone().multiplyScalar(0.95 + 0.5 * noise2(k * 1.7, z * 2.3 + end * 9, 4))); } const i2 = [ri[k], ri[k + 1], fr[k + 1], fr[k]].map(p => p.clone().add(f)); q(i2[0], i2[1], i2[2], i2[3], k % 2 ? sc : sc.clone().multiplyScalar(0.85)); q(fr[k].clone().add(f), fr[k + 1].clone().add(f), fr[k + 1], fr[k], sc); q(ri[k + 1].clone().add(f), ri[k].clone().add(f), ri[k], ri[k + 1], sc); } }
      const lc = C(ice ? 0x6fd6ff : city ? 0xff3ea5 : 0xffd9a0), lc2 = C(city ? 0x28d0ff : ice ? 0x8a9bff : 0xffb35c);
      for (let q = 0; q < idx.length - 1; q++) { const i = idx[q], j = idx[q + 1]; if (q % 3 === 0) { const p = T.pos[i % T.n], r = T.flatRight[i % T.n], f = T.fwd[i % T.n]; const c = p.clone(); c.y += iy - 0.75; const e = r.clone().multiplyScalar(2.2), h = f.clone().multiplyScalar(0.35); st.quad(c.clone().sub(e).sub(h), c.clone().sub(e).add(h), c.clone().add(e).add(h), c.clone().add(e).sub(h), lc, 0.5, 0, 1); st.quad(c.clone().sub(e).add(h), c.clone().sub(e).sub(h), c.clone().add(e).sub(h), c.clone().add(e).add(h), lc, 0.5, 0, 1); }
        for (const s of [-1, 1]) { const A = T.point(i, s * (ix - 0.45), 1.35), B = T.point(j, s * (ix - 0.45), 1.35), u = new V(0, 0.16, 0); const z: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] = [A, B, B.clone().add(u), A.clone().add(u)]; st.quad(z[0], z[1], z[2], z[3], lc2, 0.5, 0, 0.85); st.quad(z[1], z[0], z[3], z[2], lc2, 0.5, 0, 0.85); } }
      const o = this.add(st.geo(), propMaterial()); o.castShadow = true; }
  }
  private ramps() {
    const T = this.track;
    for (const j of T.jumps) { const i0 = Math.round(j.s0 / T.ds), L = Math.round(j.len / T.ds), w = T.half + 0.7, st = new Strip(), P: number[] = [], U: number[] = [], N: number[] = [], ix: number[] = []; const top = (k: number, x: number) => T.point(i0 + k, x, 0.02 + T.ramp(mod(j.s0 + Math.min(k * T.ds, j.len - 1e-3), T.length)));
      for (let k = 0; k <= L; k++) for (const x of [-w, w]) { const p = top(k, x); P.push(p.x, p.y, p.z); const u = T.up[mod(i0 + k, T.n)]; N.push(u.x, u.y, u.z); U.push(x / 2, k / 2.2); }
      for (let k = 0; k < L; k++) { const a = k * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(ix); const col = this.id === 'city' ? 0x18c8ff : this.id === 'snow' ? 0x2f7bff : 0xffb400;
      const m = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.1 }); patch(m, 'ramp', s => { s.uniforms.uC = { value: C(col) }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vU;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vU = uv;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vU; uniform vec3 uC; uniform float uTime;').replace('#include <color_fragment>', 'float cv = step(.5, fract(vU.y - abs(fract(vU.x * .5) - .5) * 1.6)); diffuseColor.rgb = mix(vec3(.05, .055, .07), uC, cv); float pl = pow(.5 + .5 * sin(uTime * 7. - vU.y * 2.4), 4.);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = uC * cv * (.15 + pl * .9);'); });
      this.add(g, m); const dk = C(0x22242c), gl = C(col), e = L;
      for (const s of [-1, 1]) for (let k = 0; k < L; k++) { const a = T.point(i0 + k, s * w), b = T.point(i0 + k + 1, s * w), c = top(k + 1, s * w), d = top(k, s * w); s < 0 ? st.quad(a, b, c, d, dk, 0.5) : st.quad(b, a, d, c, dk, 0.5); const u = new V(0, 0.14, 0); s < 0 ? st.quad(d, c, c.clone().add(u), d.clone().add(u), gl, 0.4, 0, 0.7) : st.quad(c, d, d.clone().add(u), c.clone().add(u), gl, 0.4, 0, 0.7); s < 0 ? st.quad(c, d, d.clone().add(u), c.clone().add(u), gl, 0.4, 0, 0.7) : st.quad(d, c, c.clone().add(u), d.clone().add(u), gl, 0.4, 0, 0.7); }
      st.quad(T.point(i0 + e, w), T.point(i0 + e, -w), top(e, -w), top(e, w), dk, 0.5); this.add(st.geo(), propMaterial()); }
  }
  private pads() {
    const T = this.track, m = new THREE.MeshBasicMaterial({ transparent: true, fog: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    m.onBeforeCompile = s => { Object.assign(s.uniforms, shared); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vU;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vU = uv;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vU; uniform float uTime;').replace('#include <map_fragment>', 'float x = abs(vU.x - .5) * 2.; float f = fract(vU.y * 3.2 + x * .55 - uTime * 1.9); float a = smoothstep(.0, .06, f) * smoothstep(.62, .5, f) * smoothstep(.93, .86, x); float ed = smoothstep(.9, .94, x) + smoothstep(.96, .98, abs(vU.y - .5) * 2.); vec3 c = mix(vec3(1., .22, .02), vec3(1., .85, .2), a); diffuseColor = vec4(c * (.25 + a * 3.2 + ed * 2.2), .88);'); };
    for (const p of T.pads) { const P: number[] = [], U: number[] = [], ix: number[] = [], w = 2.6; for (let k = -4; k <= 4; k++) for (const s of [-1, 1]) { const q = T.point(p.i + k, p.lat + s * w, 0.03); P.push(q.x, q.y, q.z); U.push(s < 0 ? 0 : 1, (k + 4) / 8); } for (let k = 0; k < 8; k++) { const a = k * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(ix); this.add(g, m, false, false).renderOrder = 1; }
  }

  // ---------------------------------------------------------------- instancing
  private bins = new Map<string, { part: Part; m: THREE.Matrix4[]; c: THREE.Color[] }>();
  private put(part: Part, p: THREE.Vector3, yaw = 0, s: number | THREE.Vector3 = 1, color?: THREE.Color, tilt?: THREE.Quaternion, cell = 90) {
    const k = `${part.name}|${Math.floor(p.x / cell)}|${Math.floor(p.z / cell)}`; let b = this.bins.get(k); if (!b) this.bins.set(k, b = { part, m: [], c: [] });
    const q = new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), yaw); if (tilt) q.premultiply(tilt); b.m.push(new THREE.Matrix4().compose(p, q, typeof s === 'number' ? new V(s, s, s) : s)); b.c.push(color ?? new THREE.Color(1, 1, 1));
  }
  private flush(mats: { leaf?: THREE.Material; needle?: THREE.Material } = {}, cast = true) {
    for (const b of this.bins.values()) for (const k of ['solid', 'leaf', 'needle'] as const) { const g = b.part[k]; if (!g) continue; const o = new THREE.InstancedMesh(g, k === 'solid' ? propMaterial() : mats[k]!, b.m.length); b.m.forEach((m, i) => { o.setMatrixAt(i, m); o.setColorAt(i, k === 'solid' && b.part.name.includes('tree') ? new THREE.Color(1, 1, 1) : b.c[i]); }); o.castShadow = cast; o.receiveShadow = true; o.computeBoundingSphere(); this.g.add(o); }
    this.bins.clear();
  }
  private frame(i: number, lat: number, face: number) { i = Math.round(i); const T = this.track, p = T.point(i, lat), f = T.fwd[mod(i, T.n)], yaw = Math.atan2(f.x, f.z) + face; const u = T.up[mod(i, T.n)]; return { p, yaw, tilt: new THREE.Quaternion().setFromUnitVectors(new V(0, 1, 0), u) }; }

  private walls(props: Model) {
    const T = this.track, seg = 4 / T.ds, cnt = Math.floor(T.n / seg), w = T.wall + 0.45;
    for (let k = 0; k < cnt; k++) for (const s of [-1, 1]) { const i = Math.round((k + 0.5) * T.n / cnt), c = T.turn(i, -7, 14) / (14 * T.ds), outer = Math.abs(c) > 0.022 && Math.sign(c) !== s; const { p, yaw, tilt } = this.frame(i, s * w, s > 0 ? Math.PI / 2 : -Math.PI / 2);
      const len = (T.n / cnt) * T.ds * (1 - s * c * w) / 4;
      if (T.tunnel[mod(i, T.n)]) continue; if (outer && !T.bridge[mod(i, T.n)] && this.id !== 'city') { for (let q = 0; q < 4; q++) { const f = this.frame(i + (q - 1.5) * seg / 4, s * (w + 0.12), 0); this.put(props.tyres, f.p, k * 7 + q, 1.12, undefined, f.tilt, 70); } } else this.put(this.id === 'city' || T.bridge[mod(i, T.n)] ? props.guard : props.barrier, p, yaw, new V(len * 1.01, 1, 1), this.id === 'snow' && !T.bridge[mod(i, T.n)] ? C(0xbcd6ff) : undefined, tilt, 70); }
    this.flush();
  }
  private sign(w: number, h: number, t: THREE.Texture, p: THREE.Vector3, yaw: number, glow = 0.35) { const m = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: glow * (this.theme.night ? 3.2 : 1), roughness: 0.5 }); patch(m, 'sign', () => {}); const o = this.add(new THREE.PlaneGeometry(w, h), m, false); o.position.copy(p); o.rotation.y = yaw; return o; }

  private start(props: Model) {
    const T = this.track, f = T.fwd[0], yaw = Math.atan2(f.x, f.z), p = T.pos[0].clone(), k = (T.wall + 1.9) / 12.4; const o = this.add(props.gantry.solid!, propMaterial()); o.position.copy(p); o.position.y -= 0.6; o.rotation.y = yaw; o.scale.set(k, 1, 1);
    const title = canvasTex(2048, 176, c => { const g = c.createLinearGradient(0, 0, 2048, 0); g.addColorStop(0, '#ff3d2e'); g.addColorStop(0.5, '#ff9a1f'); g.addColorStop(1, '#ff3d2e'); c.fillStyle = g; c.fillRect(0, 0, 2048, 176); for (let x = 0; x < 2048; x += 44) for (let y = 0; y < 4; y++) if (((x / 44) + y) % 2 === 0 && (x < 330 || x > 1700)) { c.fillStyle = 'rgba(255,255,255,.92)'; c.fillRect(x, y * 44, 44, 44); } c.fillStyle = '#fff'; c.font = `900 132px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowOffsetY = 7; c.fillText('泡 泡 卡 丁 车', 1024, 94); });
    for (const s of [-1, 1]) { const q = p.clone().addScaledVector(f, s * 0.82); q.y += 8.6; this.sign(22.2 * k, 1.8, title, q, yaw + (s < 0 ? Math.PI : 0), 0.4); }
    // start lamps
    for (let i = 0; i < 4; i++) { const m = new THREE.MeshBasicMaterial({ color: 0x120404 }); this.bulbs.push(m); const b = new THREE.Mesh(new THREE.SphereGeometry(0.46, 24, 16), m); const q = p.clone().addScaledVector(f, -1.0).addScaledVector(T.flatRight[0], (i - 1.5) * 1.35); q.y += 6.55; b.position.copy(q); this.g.add(b); }
    const st = new Strip(), d = C(0x14161d), c = p.clone().addScaledVector(f, -0.7); c.y += 6.55; const r = T.flatRight[0].clone().multiplyScalar(3.1), u = new V(0, 0.72, 0); st.quad(c.clone().add(r).sub(u), c.clone().sub(r).sub(u), c.clone().sub(r).add(u), c.clone().add(r).add(u), d, 0.4); st.quad(c.clone().sub(r).sub(u), c.clone().add(r).sub(u), c.clone().add(r).add(u), c.clone().sub(r).add(u), d, 0.4); this.add(st.geo(), propMaterial());
    // stands + bouncing crowd
    const fans: THREE.Matrix4[] = [], fc: THREE.Color[] = [], pal = [0xff5a4a, 0x3a9bff, 0xffd23a, 0x4ad07a, 0xffffff, 0xb06aff, 0xff9a3a].map(C);
    for (const [i0, s, cnt] of [[-34, -1, 3], [14, 1, 2], [26, -1, 2]] as [number, number, number][]) for (let a = 0; a < cnt; a++) { const i = mod(i0 + a * 19, T.n), F = this.frame(i, s * (T.wall + 3.4), 0); F.p.y = T.pos[i].y - 0.3; const ya = Math.atan2(T.flatRight[i].x, T.flatRight[i].z) + (s > 0 ? Math.PI : 0); const g = this.add(props.stand.solid!, propMaterial()); g.position.copy(F.p); g.rotation.y = ya; g.updateMatrix();
      for (let r2 = 0; r2 < 7; r2++) for (let k2 = 0; k2 < 27; k2++) if (this.rng.chance(0.78)) { const l = new V(-9 + 0.5 + k2 * 0.66, 0.95 + r2 * 0.62, -(r2 * 0.98 - 0.02)); fans.push(new THREE.Matrix4().compose(l.applyMatrix4(g.matrix), new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), ya + this.rng.range(-0.4, 0.4)), new V(1, 1, 1).multiplyScalar(this.rng.range(0.95, 1.2)))); fc.push(this.rng.pick(pal).clone().lerp(C(0xffffff), 0.25)); } }
    const cm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }); patch(cm, 'crowd', s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\n float ph = fract(sin(dot(instanceMatrix[3].xz, vec2(12.98, 78.23))) * 437.5) * 6.28; float j = abs(sin(uTime * (5. + ph * .35) + ph)); transformed.y += j * .22 * step(1.2, ph); transformed.x += sin(uTime * 7. + ph) * .10 * smoothstep(.45, .95, position.y);\n#endif'); });
    for (const [q, n] of ['fanA', 'fanB', 'fanC'].entries()) { const m = fans.filter((_, i) => i % 3 === q); if (!m.length) continue; const im = new THREE.InstancedMesh(props[n].solid!, cm, m.length); m.forEach((x, i) => { im.setMatrixAt(i, x); im.setColorAt(i, fc[i * 3 + q]); }); im.receiveShadow = true; im.computeBoundingSphere(); this.g.add(im); }
    // feather flags down the straight
    const fg = new THREE.PlaneGeometry(1.5, 4.6, 8, 14).translate(0.78, 5.0, 0), fm = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8, vertexColors: true }); fg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(fg.attributes.position.count * 3).fill(1), 3)); patch(fm, 'flag', s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying vec2 vU;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vU = uv; float fp = instanceMatrix[3].x; float amp = uv.x * uv.x; transformed.z += sin(uTime * 6. - uv.x * 4. + fp + uv.y * 2.) * .32 * amp; transformed.x -= .2 * amp;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vU;').replace('#include <color_fragment>', '#include <color_fragment>\n if (vU.y > 1. - pow(vU.x, 3.) * .5 || vU.y < pow(vU.x, 4.) * .25) discard; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.), step(.62, fract(vU.y * 3. + vU.x * .7)));'); });
    const fl: { p: THREE.Vector3; y: number; c: number }[] = []; for (let i = -48; i <= 66; i += 9) for (const s of [-1, 1]) { const F = this.frame(i, s * (T.wall + 1.7), 0); fl.push({ p: F.p, y: F.yaw + Math.PI / 2, c: [0xff3b30, 0xffc400, 0x1e90ff, 0x2ecc71][mod(i / 9, 4)] }); this.put(props.flagpole, F.p); } this.flush();
    const im = new THREE.InstancedMesh(fg, fm, fl.length); fl.forEach((x, i) => { im.setMatrixAt(i, new THREE.Matrix4().compose(x.p, new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), x.y), new V(1, 1, 1))); im.setColorAt(i, C(x.c)); }); im.castShadow = true; im.computeBoundingSphere(); this.g.add(im);
  }
  lights(n: number, go: boolean) { this.bulbs.forEach((m, i) => (go ? m.color.setRGB(0.2, 5, 0.8) : i < n ? m.color.setRGB(6, 0.35, 0.15) : m.color.setRGB(0.05, 0.015, 0.015))); }

  private pools: THREE.Matrix4[] = [];
  private ads() {
    const A: [string, string, string, string][] = [['氮气可乐', 'N₂O COLA · 一口起飞', '#e4002b', '#ffffff'], ['泡泡轮胎', 'PAOPAO TIRES · 抓得住才敢漂', '#0a57d5', '#ffd400'], ['漂移学院', 'DRIFT ACADEMY · 包教包会', '#111318', '#ff7a00'], ['极速机油', 'TURBO OIL · 越跑越顺', '#0f9d58', '#ffffff'], ['飞鼠速递', 'FLYING SQUIRREL · 弯道也准时', '#7a2ff7', '#ffe9a8'], ['星星糖', 'STAR CANDY · 甜到加速', '#ff5fa2', '#fff6d8']];
    return A.map(([a, b, bg, fg]) => canvasTex(1024, 400, c => { c.fillStyle = bg; c.fillRect(0, 0, 1024, 400); c.save(); c.globalAlpha = 0.13; c.fillStyle = fg; for (let i = -4; i < 14; i++) { c.beginPath(); c.moveTo(i * 110, 400); c.lineTo(i * 110 + 55, 400); c.lineTo(i * 110 + 255, 0); c.lineTo(i * 110 + 200, 0); c.fill(); } c.restore(); c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `900 190px ${FONT}`; c.fillText(a, 512, 170); c.font = `700 48px ${FONT}`; c.fillText(b, 512, 325); }));
  }
  private furniture(props: Model, _h: Model) {
    const T = this.track, off = T.wall + 2.2, ads = this.ads(); let ad = 0, last = -99;
    const chev = canvasTex(512, 192, c => { c.fillStyle = this.id === 'city' ? '#08131c' : '#fff'; c.fillRect(0, 0, 512, 192); c.fillStyle = this.id === 'snow' ? '#1560e0' : this.id === 'city' ? '#19d3ff' : '#e0221a'; for (let i = 0; i < 4; i++) { const x = 22 + i * 122; c.beginPath(); c.moveTo(x, 18); c.lineTo(x + 52, 18); c.lineTo(x + 108, 96); c.lineTo(x + 52, 174); c.lineTo(x, 174); c.lineTo(x + 56, 96); c.fill(); } });
    for (let i = 0; i < T.n; i++) {
      if (T.tunnel[i]) continue; const br = T.bridge[i] || this.viaduct(i), c = T.turn(i, -6, 12) / (12 * T.ds);
      if (i % (this.id === 'city' ? 22 : 30) === 12) { const s = (i / 30 | 0) % 2 ? 1 : -1, F = this.frame(i, s * (br ? T.wall + 0.7 : off), s > 0 ? -Math.PI / 2 : Math.PI / 2); if (!br) F.p.y -= 0.25; const L = this.frame(i, s * (T.half - 2.2), 0); L.p.addScaledVector(T.up[i], 0.06); this.pools.push(new THREE.Matrix4().compose(L.p, L.tilt, new V(19, 1, 19))); this.put(this.id === 'forest' ? props.lantern : props.lamp, F.p, F.yaw + Math.PI, this.id === 'forest' ? 1.15 : 1.1); }
      if (Math.abs(c) > 0.03 && i % 9 === 0 && !br) { const s = c > 0 ? -1 : 1, F = this.frame(i, s * (off + 0.7), 0), r = T.flatRight[i], ya = Math.atan2(-r.x * s, -r.z * s); this.put(props.chevron, F.p, ya); const q = F.p.clone(); q.y += 1.75; q.addScaledVector(r, -s * 0.12); const o = this.sign(3.6, 1.3, chev, q, ya, 0.45); if (s > 0) { o.scale.x = 1; } else o.scale.x = 1; const right = new V(Math.cos(ya), 0, -Math.sin(ya)), wantDir = r.clone().multiplyScalar(c > 0 ? 1 : -1).add(T.fwd[i]); if (right.dot(wantDir) < 0) o.rotation.z = Math.PI; }
      if (i - last > 100 && Math.abs(c) < 0.012 && T.maxCurv(i, 0, 40) < 0.03 && i > 70 && i < T.n - 70 && !br) { last = i; const s = ad % 2 ? 1 : -1, F = this.frame(i, s * (T.wall + 5.5), 0), f = T.fwd[i], r = T.flatRight[i]; F.p.y = Math.min(F.p.y, this.height(F.p.x, F.p.z) + 0.5); const face = f.clone().multiplyScalar(-1).addScaledVector(r, -s * 0.75), ya = Math.atan2(face.x, face.z); this.put(props.board, F.p, ya); const q = F.p.clone(); q.y += 4.0; q.addScaledVector(face.normalize(), 0.2); this.sign(8.8, 3.35, ads[ad++ % ads.length], q, ya, 0.35); }
    }
    if (this.theme.night || this.id === 'snow') { const n = this.pools.length, m = new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(0xffc98a).multiplyScalar(this.theme.night ? 0.62 : 0.10), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), o = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m, n); this.pools.forEach((x, i) => o.setMatrixAt(i, x)); o.frustumCulled = false; o.renderOrder = 1; this.g.add(o); }
    this.flush();
    if (this.id !== 'city') for (let k = 0; k < 6; k++) { const a = k / 6 * 6.28 + 0.6, o = this.add(props.balloon.solid!, propMaterial()); const b = new V(this.ctr.x + Math.cos(a) * this.ext * 0.8, 52 + (k * 37) % 34, this.ctr.z + Math.sin(a) * this.ext * 0.8); o.scale.setScalar(1.4); this.anim.push({ update: (_d, t) => { o.position.set(b.x + Math.sin(t * 0.05 + k) * 14, b.y + Math.sin(t * 0.3 + k * 2) * 2, b.z + Math.cos(t * 0.04 + k) * 14); o.rotation.y = t * 0.05 + k; } }); }
  }
  free(x: number, z: number, r: number) { const [d, i] = this.near.q(x, z), T = this.track; if (d < T.wall + r) return false; if (i >= 0 && T.tunnel[i] && d < T.wall + 16 + r) return false; if (T.lake && Math.hypot(x - T.lake.x, z - T.lake.z) < T.lake.r + 8 + r) return false; if (i >= 0 && (i < 75 || i > T.n - 50) && d < T.wall + 13 + r) return false; return true; }

  private scatter(nat: Model, rocks: Model, houses: Model, props: Model) {
    const T = this.track, R = this.rng, snow = this.id === 'snow', E = this.ext + 150, leaf = foliageMaterial(tex('leaf.png'), 'leaf'), needle = foliageMaterial(tex('needle.png'), 'needle'); const taken: [number, number, number][] = []; const ok = (x: number, z: number, r: number) => taken.every(t => Math.hypot(t[0] - x, t[1] - z) > t[2] + r); const gp = (x: number, z: number, sink = 0.15) => new V(x, this.height(x, z) - sink, z);
    // hamlets
    const sets = snow ? ['cabinA', 'cabinB'] : ['houseA', 'houseB', 'houseC']; let made = 0;
    for (let tr = 0; tr < 900 && made < (snow ? 16 : 26); tr++) { const i = R.int(80, T.n - 60), s = R.chance(0.5) ? 1 : -1, d = R.range(T.wall + 9, T.wall + 26), p = T.point(i, s * d); if (!this.free(p.x, p.z, 7.5) || !ok(p.x, p.z, 6.5)) continue; const r = T.flatRight[i], ya = Math.atan2(-r.x * s, -r.z * s) + R.range(-0.4, 0.4), sc = R.range(1.15, 1.45); this.put(houses[sets[made % sets.length]], gp(p.x, p.z, 0.5), ya, sc); taken.push([p.x, p.z, 7]); made++; }
    if (!snow) for (let tr = 0, m = 0; tr < 200 && m < 3; tr++) { const i = R.int(100, T.n), s = R.chance(0.5) ? 1 : -1, p = T.point(i, s * R.range(48, 75)); if (!this.free(p.x, p.z, 20) || !ok(p.x, p.z, 14)) continue; m++; taken.push([p.x, p.z, 9]); const g = gp(p.x, p.z, 0.4), ya = Math.atan2(T.pos[i].x - p.x, T.pos[i].z - p.z), sc = 1.7, a = this.add(houses.windmill.solid!, propMaterial()), b = this.add(houses.windmill_blades.solid!, propMaterial()); a.position.copy(g); b.position.copy(g).add(new V(Math.sin(ya) * 2.7 * sc, 10.3 * sc, Math.cos(ya) * 2.7 * sc)); a.scale.setScalar(sc); b.scale.setScalar(sc); a.rotation.y = ya; b.rotation.order = 'YXZ'; b.rotation.y = ya; this.anim.push({ update: (_d, t) => { b.rotation.z = -t * 0.5; } }); }
    const greens = snow ? [0x2f7d58, 0x2a6a5c, 0x3f8a5a].map(C) : [0x7fbf3a, 0x5fa52f, 0x9ccc42, 0x4c9a35, 0xb8c43a].map(C), autumn = [0xf0a030, 0xe8772a, 0xf2c23c].map(C), pines = snow ? [0x2c7a5e, 0x24685a, 0x3a8a68].map(C) : [0x2f7a3c, 0x3b8a40, 0x27683a].map(C);
    const step = this.quality ? 6.2 : 8;
    for (let x = this.ctr.x - E; x < this.ctr.x + E; x += step) for (let z = this.ctr.z - E; z < this.ctr.z + E; z += step) { const px = x + R.range(-2.7, 2.7), pz = z + R.range(-2.7, 2.7), [d] = this.near.q(px, pz); if (!this.free(px, pz, 2.6)) continue; const far = d > 58, dens = fbm2(px / 46, pz / 46, 3, 71); if (!R.chance(d < 34 ? 0.34 + (dens - 0.4) * 1.3 : 0.16 + (dens - 0.42) * 2.4)) continue; if (!ok(px, pz, 2.2)) continue;
      const roll = R.next(), col = (a: THREE.Color[]) => R.pick(a).clone().multiplyScalar(R.range(0.82, 1.12)), y = R.range(0, 6.28);
      if (snow ? roll < 0.72 : roll < 0.30) this.put(nat[far ? 'pineAl_wood' : R.chance(0.5) ? 'pineA_wood' : 'pineB_wood'], gp(px, pz), y, R.range(0.95, 1.75), col(pines));
      else if (!snow && roll < 0.78) this.put(nat[far ? 'treeAl_wood' : R.pick(['treeA_wood', 'treeB_wood', 'treeC_wood'])], gp(px, pz), y, R.range(1.05, 1.65), R.chance(0.09) ? col(autumn) : col(greens));
      else if (far) continue; else if (roll < 0.88) this.put(nat[R.chance(0.5) ? 'bushA_leaf' : 'bushB_leaf'], gp(px, pz, 0.1), y, R.range(0.9, 1.6), col(greens)); else if (roll < 0.95) this.put(rocks[R.pick(['rockA', 'rockB', 'rockC'])], gp(px, pz, 0.3), y, R.range(0.6, 1.9)); else if (snow) this.put(R.chance(0.45) ? props.snowman : rocks[R.chance(0.5) ? 'crystalA' : 'crystalB'], gp(px, pz, 0.1), y, R.range(0.9, 1.4)); else this.put(rocks.mushroom, gp(px, pz, 0.1), y, R.range(0.8, 1.9)); }
    // dress the tunnel mouths with boulders and shrubs
    for (const [a, b] of T.def.tunnels) for (const [i, e] of [[T.at(a), -1], [T.at(b), 1]]) for (let q = 0; q < 26; q++) { const an = R.range(0.02, 0.98) * Math.PI, w = T.wall + R.range(4.5, 12), p = T.pos[i].clone().addScaledVector(T.flatRight[i], -Math.cos(an) * w).addScaledVector(T.fwd[i], e * R.range(-0.5, 1.8)); p.y += Math.sin(an) * R.range(9.8, 14) - 0.6; const low = Math.sin(an) < 0.35; this.put(!snow && R.chance(0.45) ? nat[R.chance(0.5) ? 'bushA_leaf' : 'bushB_leaf'] : rocks[R.pick(['rockA', 'rockB', 'rockC'])], p, R.range(0, 6.28), low ? R.range(2.2, 3.8) : R.range(1.3, 2.6), R.chance(0.5) && !snow ? col0(R) : undefined); }
    // merge wood + leaf nodes: a "*_wood" placement also plants its foliage
    const extra: [Part, { m: THREE.Matrix4[]; c: THREE.Color[] }, string][] = []; for (const [k, b] of this.bins) if (b.part.name.endsWith('_wood')) { const l = nat[b.part.name.replace('_wood', '_leaf')]; if (l) extra.push([l, b, k]); } for (const [part, b, k] of extra) this.bins.set(k + 'L', { part, m: b.m, c: b.c });
    this.flush({ leaf, needle });
    const fl = nat.bushB_fl; if (fl) { /* flowers ride on the bush */ }
  }
  private grass() {
    const T = this.track, R = this.rng, snow = this.id === 'snow', N = this.quality ? 1 : 0.5, blades = 6, P: number[] = [], U: number[] = [], ix: number[] = [], q = new Rng(3);
    for (let b = 0; b < blades; b++) { const a = q.range(0, 6.28), r = q.range(0, 0.24), w = q.range(0.025, 0.042), h = q.range(0.7, 1.15), l = q.range(0.1, 0.4), cx = Math.cos(a) * r, cz = Math.sin(a) * r, dx = Math.cos(a + 1.57 + q.range(-1, 1)), dz = Math.sin(a + 1.57 + q.range(-1, 1)), k = P.length / 3; for (const [s, y, ww] of [[-1, 0, 1], [1, 0, 1], [-1, 0.55, 0.75], [1, 0.55, 0.75], [0, 1, 0]]) { P.push(cx + dx * w * s * ww + Math.cos(a) * l * y * y, y * h, cz + dz * w * s * ww + Math.sin(a) * l * y * y); U.push(s, y); } ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(ix);
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(P.length).fill(1), 3)); const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8, envMapIntensity: 0.8, vertexColors: true }), gu = this.gu; patch(m, 'grass', s => { Object.assign(s.uniforms, gu); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime, uWind; varying vec3 vG; ${GROUND}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n vec3 ip = instanceMatrix[3].xyz; float g2 = uv.y * uv.y; vec2 wv = texture2D(uDetail, ip.xz * .006 + uTime * vec2(.02, .013)).rg; transformed.x += (sin(uTime * 2.3 + ip.x * .5 + ip.z * .3) * .12 + (wv.x - .5) * .9) * g2 * uWind; transformed.z += cos(uTime * 1.9 + ip.z * .4) * .09 * g2 * uWind; vG = groundCol(ip.xz, 1.) * mix(.5, 1.45, uv.y);`); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <color_fragment>', 'diffuseColor.rgb *= vG;').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); });
    const sec = 34, cnt = Math.ceil(T.n / sec), list: { o: THREE.InstancedMesh; c: THREE.Vector3 }[] = []; const mt = new THREE.Matrix4(), qt = new THREE.Quaternion(), Y = new V(0, 1, 0); if (snow) return;
    for (let k = 0; k < cnt; k++) { const M: THREE.Matrix4[] = [], col: THREE.Color[] = []; for (let c = 0; c < 1500 * N; c++) { const i = k * sec + R.int(0, sec), s = R.chance(0.5) ? 1 : -1, u = R.next(), ii = mod(i, T.n); if (T.bridge[ii] || T.tunnel[ii]) continue; const inside = u < 0.3, lat = inside ? R.range(T.half + CURB + 0.35, T.wall - 0.1) : T.wall + 1.1 + (u - 0.3) * 22; let p: THREE.Vector3; if (inside) p = T.point(i, s * lat, -0.03); else { p = T.point(i, s * lat); const [d] = this.near.q(p.x, p.z); if (d < T.wall + 1) continue; if (T.lake && Math.hypot(p.x - T.lake.x, p.z - T.lake.z) < T.lake.r + 7) continue; p.y = this.height(p.x, p.z) - 0.05; } if (fbm2(p.x / 9, p.z / 9, 2, 5) < 0.36) continue; const h = (inside ? R.range(0.16, 0.3) : R.range(0.35, 0.75)); mt.compose(p, qt.setFromAxisAngle(Y, R.range(0, 6.28)), new V(inside ? 0.8 : 1.15, h, inside ? 0.8 : 1.15)); M.push(mt.clone()); const f = !inside && R.chance(0.05); col.push(f ? R.pick([0xffe14a, 0xffffff, 0xff8fb8]).valueOf() ? C(R.pick([0xfff06a, 0xffffff, 0xffa0c8])).multiplyScalar(2.6) : C(0xffffff) : new THREE.Color(1, 1, 1).multiplyScalar(R.range(0.85, 1.2))); }
      if (!M.length) continue; const o = new THREE.InstancedMesh(g, m, M.length); M.forEach((x, i) => { o.setMatrixAt(i, x); o.setColorAt(i, col[i]); }); o.receiveShadow = true; o.computeBoundingSphere(); this.g.add(o); list.push({ o, c: T.pos[mod(k * sec + sec / 2, T.n)] }); }
    this.anim.push({ update: (_d, _t, cam) => { for (const l of list) l.o.visible = l.c.distanceToSquared(cam.position) < 105 * 105; } });
  }

  // ---------------------------------------------------------------- city
  private cityscape(city: Model, props: Model) {
    const T = this.track, R = this.rng, M: THREE.Matrix4[] = [], S: number[] = [], K: number[] = [], roofs = new Strip(), used: [number, number, number][] = [], fronts: { p: THREE.Vector3; yaw: number; w: number; h: number }[] = [];
    const place = (x: number, z: number, w: number, d: number, h: number, yaw: number) => { const r = Math.hypot(w, d) / 2; const [q] = this.near.q(x, z); if (q < T.wall + 3 + Math.min(w, d) / 2 + 1) return false; const c = Math.cos(yaw), s = Math.sin(yaw); for (const [a, b] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [0, d / 2], [0, -d / 2], [w / 2, 0], [-w / 2, 0]]) if (this.near.q(x + a * c + b * s, z - a * s + b * c)[0] < T.wall + 2.6) return false; if (!this.free(x, z, 1)) return false; if (used.some(u => Math.hypot(u[0] - x, u[1] - z) < (u[2] + r) * 0.8)) return false; used.push([x, z, r]);
      M.push(new THREE.Matrix4().compose(new V(x, -0.6 + h / 2, z), new THREE.Quaternion().setFromAxisAngle(new V(0, 1, 0), yaw), new V(w, h, d))); S.push(w, h, d, R.next()); K.push(R.next(), R.next(), R.next()); fronts.push({ p: new V(x, -0.6, z).add(new V(Math.sin(yaw) * d / 2, 0, Math.cos(yaw) * d / 2)), yaw, w, h }); return true; };
    for (let i = 0; i < T.n; i += 5) for (const s of [-1, 1]) { const w = R.range(11, 19), d = R.range(10, 16), r = T.flatRight[i], b = T.pos[i], off = T.wall + 4.5 + d / 2 + R.range(0, 4) + ((i < 75 || i > T.n - 50) ? 11 : 0), y = Math.atan2(-r.x * s, -r.z * s); place(b.x + r.x * s * off, b.z + r.z * s * off, w, d, R.range(13, 34) + (R.chance(0.25) ? 22 : 0) + Math.max(0, b.y), y); }
    const E = this.ext + 170; for (let x = -E; x < E; x += 24) for (let z = -E; z < E; z += 24) { const px = this.ctr.x + x + R.range(-6, 6), pz = this.ctr.z + z + R.range(-6, 6), [d] = this.near.q(px, pz); if (d < 34) continue; const dc = Math.hypot(x, z) / E; place(px, pz, R.range(13, 21), R.range(13, 21), R.range(24, 60) + (R.chance(0.2) ? 45 : 0) + dc * 22, R.pick([0, 1.571, 0.4])); }
    const g = new THREE.BoxGeometry(1, 1, 1), m = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.1, envMapIntensity: 0.8 }); g.setAttribute('aS', new THREE.InstancedBufferAttribute(new Float32Array(S), 4)); g.setAttribute('aK', new THREE.InstancedBufferAttribute(new Float32Array(K), 3));
    patch(m, 'facade', s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aS; attribute vec3 aK; varying vec4 vS; varying vec3 vK, vL, vLN;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vS = aS; vK = aK; vL = (position + .5) * aS.xyz; vLN = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vS; varying vec3 vK, vL, vLN; uniform float uTime; float hh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`)
        .replace('#include <color_fragment>', `vec2 q = abs(vLN.x) > .5 ? vL.zy : vL.xy; float W = abs(vLN.x) > .5 ? vS.z : vS.x; vec3 base = mix(vec3(.05, .055, .085), mix(vec3(.10, .07, .09), vec3(.06, .09, .11), vK.x), vK.y); vec3 em = vec3(0.); float ro = .55;
          if (abs(vLN.y) < .5) { float cw = mix(1.25, 2.1, vK.z), ch = mix(2.5, 3.1, vK.x); vec2 g0 = q / vec2(cw, ch); vec2 id = floor(g0), f = fract(g0); vec2 aa = fwidth(g0) + 1e-3; float mx = mix(.1, .22, vK.y), my = mix(.16, .3, vK.z); if (vS.w > .72) mx = .04; float win = smoothstep(mx - aa.x, mx + aa.x, f.x) * smoothstep(1. - mx + aa.x, 1. - mx - aa.x, f.x) * smoothstep(my - aa.y, my + aa.y, f.y) * smoothstep(.96 + aa.y, .96 - aa.y, f.y); float lod = clamp(max(aa.x, aa.y) * 1.6, 0., 1.); win = mix(win, .55, lod);
            float seed = floor(vS.w * 997. + .5) * .37; float r = hh(id + seed), fl = hh(vec2(id.y, seed)); float lit = step(mix(.93, .52, fl * fl), r); lit = mix(lit, .22, lod * lod); vec3 wc = mix(vec3(1., .66, .3), mix(vec3(.55, .8, 1.), vec3(1., .85, .62), step(.35, hh(id.yx + seed + 9.))), step(.4, hh(vec2(id.y + 5., seed)))); float inn = .55 + .45 * hh(id * 3.1 + seed) ; em = wc * win * lit * inn * inn * .85; base = mix(base, vec3(.012, .016, .026), win); ro = mix(.6, .1, win);
            if (q.y < 4.6) { float sh = step(.35, q.y) * step(q.y, 3.6); vec2 sf = vec2(fract(q.x / 3.6), 0.); float col = smoothstep(.03, .05, sf.x) * smoothstep(.97, .95, sf.x); vec3 sc = .5 + .5 * cos(6.28 * (hh(vec2(floor(q.x / 7.2), seed)) + vec3(0., .33, .67))); em = mix(vec3(1., .78, .52), sc, .45) * sh * col * (.7 + .5 * hh(vec2(floor(q.x / .6), seed))); if (q.y > 3.7 && q.y < 4.5) em = sc * 2.6; base *= .5; }
            float top = vS.y - q.y; if (top < .5 && vK.x > .45) em += (.5 + .5 * cos(6.28 * (vK.y + vec3(0., .33, .67)))) * 2.6; float eg = min(q.x, W - q.x); if (eg < .12 && vK.z > .82) em += (.5 + .5 * cos(6.28 * (vK.x * 1.7 + vec3(0., .33, .67)))) * 3.; }
          diffuseColor.rgb = base;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = ro;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = em;'); });
    const o = new THREE.InstancedMesh(g, m, M.length); M.forEach((x, i) => o.setMatrixAt(i, x)); o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; this.g.add(o);
    // neon: vertical shop signs + big screens
    const words = ['拉面', '漂移', '氮气', '夜市', '茶餐厅', '酒吧', '游戏厅', '极速', '烧烤', '唱片', '洗车', '泡泡堂', '火锅', '轮胎', '改装', '二手车'], cols = ['#ff2e88', '#19d3ff', '#ffb12e', '#7dff5a', '#b06bff', '#ff5a3c'];
    const neon = words.map((w, i) => canvasTex(160, 160 * w.length + 60, c => { const H = 160 * w.length + 60, k = cols[i % 6]; c.fillStyle = '#07070d'; c.fillRect(0, 0, 160, H); c.strokeStyle = k; c.lineWidth = 9; c.shadowColor = k; c.shadowBlur = 24; c.strokeRect(14, 14, 132, H - 28); c.fillStyle = i % 3 ? '#fff' : k; c.font = `900 122px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; [...w].forEach((ch, j) => { c.fillText(ch, 80, 112 + j * 160); c.fillText(ch, 80, 112 + j * 160); }); })), ads = this.ads();
    const nm = neon.map(t => { const x = new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }); x.color.setScalar(2.3); return x; }), am = ads.map(t => { const x = new THREE.MeshBasicMaterial({ map: t }); x.color.setScalar(1.35); return x; });
    let sc = 0; for (const f of fronts) { const [d] = this.near.q(f.p.x, f.p.z); if (d > 40) continue; const right = new V(Math.cos(f.yaw), 0, -Math.sin(f.yaw)), out = new V(Math.sin(f.yaw), 0, Math.cos(f.yaw)), road = Math.max(0, T.pos[Math.max(0, this.near.q(f.p.x, f.p.z)[1])].y);
      if (R.chance(0.75)) { const k = R.int(0, words.length), n = words[k].length, h = n * 2.1 + 0.8, s = R.chance(0.5) ? 1 : -1, w = new THREE.Mesh(new THREE.PlaneGeometry(2.1, h), nm[k]); w.position.copy(f.p).addScaledVector(right, s * (f.w / 2 - 0.4)).addScaledVector(out, 1.3); w.position.y = road + R.range(5, 8) + h / 2; w.rotation.y = f.yaw + Math.PI / 2; if (w.position.y + h / 2 < f.h - 1) this.g.add(w); }
      if (R.chance(0.3) && f.w > 12 && f.h > road + 17) { const w = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 4.1), am[sc++ % 6]); w.position.copy(f.p).addScaledVector(out, 0.25); w.position.y = road + R.range(9, 13); w.rotation.y = f.yaw; this.g.add(w); } }
    for (let i = 20; i < T.n; i += 33) { if (this.viaduct(i) || T.tunnel[i]) continue; const s = R.chance(0.5) ? 1 : -1, F = this.frame(i, s * (T.wall + 1.9), 0), r = T.flatRight[i]; F.p.y -= 0.2; this.put(R.chance(0.6) ? city.vending : props.cone, F.p, Math.atan2(-r.x * s, -r.z * s)); } this.flush();
    const tw = this.add(city.tower.solid!, propMaterial()); const spot = (a: number, r: number) => new V(this.ctr.x + Math.cos(a) * r, -0.6, this.ctr.z + Math.sin(a) * r); tw.position.copy(spot(-1.2, this.ext + 200)); tw.scale.setScalar(1.9);
    const fw = this.add(city.ferris_wheel.solid!, propMaterial()), fb = this.add(city.ferris_base.solid!, propMaterial()), fp = this.openSpot(26); fb.position.copy(fp).setY(29); fw.position.copy(fb.position); fb.scale.setScalar(1.45); fw.scale.setScalar(1.45); this.anim.push({ update: (_d, t) => { fw.rotation.z = t * 0.08; } }); void used;
  }
  private openSpot(r: number) { let best = this.ctr.clone(), bd = 0; for (let k = 0; k < 400; k++) { const a = k * 2.4, q = Math.sqrt(k / 400) * this.ext * 0.8, x = this.ctr.x + Math.cos(a) * q, z = this.ctr.z + Math.sin(a) * q, [d] = this.near.q(x, z); if (d > bd) { bd = d; best = new V(x, 0, z); } } void r; return best; }

  // ---------------------------------------------------------------- weather
  private weather() {
    const id = this.id, n = id === 'city' ? 2600 : id === 'snow' ? 3200 : 420, P = new Float32Array(n * 3 * 2), A = new Float32Array(n * 2), R = this.rng, B = 46;
    const line = id === 'city', g = new THREE.BufferGeometry(); if (line) { for (let i = 0; i < n; i++) { const x = R.range(0, B), y = R.range(0, 26), z = R.range(0, B); P.set([x, y, z, x, y, z], i * 6); A[i * 2 + 1] = 1; } } else for (let i = 0; i < n; i++) { P.set([R.range(0, B), R.range(0, 26), R.range(0, B)], i * 3); A[i] = R.next(); }
    g.setAttribute('position', new THREE.BufferAttribute(line ? P : P.slice(0, n * 3), 3)); g.setAttribute('aE', new THREE.BufferAttribute(line ? A : A.slice(0, n), 1));
    const vel = id === 'city' ? '-1.5, -26., .8' : id === 'snow' ? '1.4, -2.4, .7' : '.7, -.25, .4';
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: line ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uTime: shared.uTime, uPR: { value: 900 }, uCol: { value: C(id === 'city' ? 0x8fb4ff : id === 'snow' ? 0xffffff : 0xfff2b0) } },
      vertexShader: `attribute float aE; uniform float uTime, uPR; varying float vA; void main(){ vec3 b = vec3(${B}., 26., ${B}.); vec3 v = vec3(${vel}); vec3 p = position + v * uTime * ${line ? '1.' : '(.7 + .6 * aE)'}; ${line ? '' : 'p.xz += vec2(sin(uTime * 1.3 + aE * 40.), cos(uTime + aE * 30.)) * .5;'} vec3 o = cameraPosition - b * vec3(.5, .35, .5); p = o + mod(p - o, b); ${line ? 'p += v * aE * .034;' : ''} vec4 mv = viewMatrix * vec4(p, 1.); float d = -mv.z; vA = smoothstep(.6, 2.5, d) * smoothstep(23., 12., d) * ${line ? '.30' : id === 'snow' ? '.9' : '.55'}; gl_Position = projectionMatrix * mv; gl_PointSize = uPR * ${id === 'snow' ? '(.045 + .05 * aE)' : '.05'} / max(d, .1); }`,
      fragmentShader: `uniform vec3 uCol; varying float vA; void main(){ ${line ? 'float a = 1.;' : 'float a = smoothstep(.5, .12, length(gl_PointCoord - .5));'} gl_FragColor = vec4(uCol, a * vA); }` });
    const o = line ? new THREE.LineSegments(g, m) : new THREE.Points(g, m); o.frustumCulled = false; o.renderOrder = 20; this.g.add(o);
  }
  private minimap() {
    const T = this.track, S = 360, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d')!, sc = (S - 56) / (this.ext * 2); const m = this.mapInfo = { x: this.ctr.x, z: this.ctr.z, s: sc / S }; const P = (i: number): [number, number] => { const p = T.pos[mod(i, T.n)]; return [S / 2 - (p.x - m.x) * sc, S / 2 - (p.z - m.z) * sc]; };
    const path = () => { x.beginPath(); for (let i = 0; i <= T.n; i += 3) { const [a, b] = P(i); i ? x.lineTo(a, b) : x.moveTo(a, b); } x.closePath(); }; x.lineJoin = 'round'; x.strokeStyle = 'rgba(6,10,24,.75)'; x.lineWidth = 24; path(); x.stroke(); x.strokeStyle = '#fff'; x.lineWidth = 13; path(); x.stroke(); const [a, b] = P(0), [d, e] = P(4), an = Math.atan2(e - b, d - a); x.translate(a, b); x.rotate(an); for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#111' : '#fff'; x.fillRect(-5 + i * 5, -10 + j * 5, 5, 5); } this.map = c;
  }
  dispose() { this.g.traverse(o => { const m = o as THREE.Mesh, t = (m.material as THREE.MeshBasicMaterial | undefined)?.map; if (t && t !== glowTex) t.dispose(); if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose(); else if (m.isMesh && !(m.geometry as any).attributes.aM) m.geometry.dispose(); }); this.g.removeFromParent(); }
}
const col0 = (r: Rng) => new THREE.Color(r.pick([0x7fbf3a, 0x5fa52f, 0x9ccc42]));
const tick = () => new Promise<void>(r => setTimeout(r, 0));
