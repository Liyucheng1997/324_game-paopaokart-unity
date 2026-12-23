import * as THREE from 'three';
import { Spring, clamp, clamp01, damp, lerp, wrapAngle } from '../core/math.ts';
import type { Kart } from '../sim/kart.ts';
import { glassMaterial, loadModel, paintMaterial, patch, shared } from './materials.ts';
import type { Model } from './materials.ts';

export const COLORS: { name: string; a: number; b: number }[] = [
  { name: '极光蓝', a: 0x0b5cff, b: 0xffc21a }, { name: '烈焰红', a: 0xe31b12, b: 0xf4f4f6 }, { name: '樱花粉', a: 0xff5f9e, b: 0xfff2f6 }, { name: '青柠绿', a: 0x3fc21f, b: 0xff8a12 },
  { name: '香蕉黄', a: 0xffb400, b: 0x1b2f8f }, { name: '电光紫', a: 0x6d2cf0, b: 0x1fe0d0 }, { name: '薄荷青', a: 0x06b8c4, b: 0xffffff }, { name: '暗夜黑', a: 0x14161d, b: 0xff3a1f },
];
export const DRIVERS = [
  { id: 'huo', name: '小火', blurb: '热血冒失的红发少年', eye: '#c2410c', brow: '#8a1c05' }, { id: 'tuan', name: '团子', blurb: '佛系熊猫，过弯从不慌', eye: '#1b1b20', brow: '' },
  { id: 'kiki', name: '琪琪', blurb: '戴猫耳耳机的节奏达人', eye: '#0f9aa8', brow: '#c2185b' }, { id: 'lei', name: '阿雷', blurb: '会用表情说话的机器人', eye: '#38e1ff', brow: '' },
  { id: 'zhuang', name: '大壮', blurb: '沉稳老练的头盔车手', eye: '#3a2a1c', brow: '#2a1c12' }, { id: 'luna', name: '露娜', blurb: '来去如风的紫发小狐', eye: '#7c3aed', brow: '#4c1d95' },
];
const FACES = ['idle', 'blink', 'happy', 'hurt', 'focus', 'wow'] as const; export type FaceId = typeof FACES[number];
const faceCache = new Map<string, THREE.CanvasTexture>();
function faceTexture(d: typeof DRIVERS[number]) {
  let t = faceCache.get(d.id); if (t) return t; const S = 384, c = document.createElement('canvas'); c.width = S * 3; c.height = S * 2; const x = c.getContext('2d')!; x.lineCap = 'round'; x.lineJoin = 'round';
  const robot = d.id === 'lei', panda = d.id === 'tuan', helm = d.id === 'zhuang';
  FACES.forEach((f, i) => { x.save(); x.beginPath(); x.rect((i % 3) * S, (i / 3 | 0) * S, S, S); x.clip(); x.translate((i % 3) * S + S / 2, (i / 3 | 0) * S); const ex = S * (panda ? 0.205 : robot ? 0.2 : 0.185), ey = S * (panda ? 0.385 : robot ? 0.45 : 0.43);
    if (robot) { x.strokeStyle = x.fillStyle = d.eye; x.lineWidth = 20; x.shadowColor = d.eye; x.shadowBlur = 16; for (const s of [-1, 1]) { x.beginPath(); if (f === 'idle' || f === 'focus' || f === 'wow') { x.ellipse(s * ex, ey, S * 0.062, f === 'focus' ? S * 0.05 : f === 'wow' ? S * 0.12 : S * 0.1, 0, 0, 7); x.fill(); if (f === 'focus') { x.beginPath(); x.moveTo(s * (ex + 38), ey - 48); x.lineTo(s * (ex - 34), ey - 26); x.stroke(); } } else if (f === 'blink') { x.moveTo(s * ex - 26, ey); x.lineTo(s * ex + 26, ey); x.stroke(); } else if (f === 'happy') { x.arc(s * ex, ey + 16, 32, Math.PI * 1.05, Math.PI * 1.95); x.stroke(); } else { x.moveTo(s * ex - 24, ey - 24); x.lineTo(s * ex + 24, ey + 24); x.moveTo(s * ex + 24, ey - 24); x.lineTo(s * ex - 24, ey + 24); x.stroke(); } } x.lineWidth = 13; x.beginPath(); if (f === 'wow' || f === 'hurt') x.ellipse(0, S * 0.7, 16, 20, 0, 0, 7); else x.arc(0, S * 0.63, 34, 0.25, Math.PI - 0.25); x.stroke(); x.restore(); return; }
    for (const s of [-1, 1]) { x.save(); x.translate(s * ex, ey); const line = panda ? '#f4f4f4' : '#2a1410';
      if (f === 'blink' || f === 'happy') { x.strokeStyle = line; x.lineWidth = 13; x.beginPath(); if (f === 'blink') x.arc(0, -14, 34, 0.35, Math.PI - 0.35); else x.arc(0, 20, 34, Math.PI * 1.12, Math.PI * 1.88); x.stroke(); }
      else if (f === 'hurt') { x.strokeStyle = line; x.lineWidth = 13; x.beginPath(); x.moveTo(s * 30, -26); x.lineTo(s * -22, 0); x.lineTo(s * 30, 26); x.stroke(); }
      else { const w = panda ? 25 : 33, h = (panda ? 30 : helm ? 40 : 52) * (f === 'wow' ? 1.12 : f === 'focus' ? 0.8 : 1);
        x.fillStyle = '#fff'; x.beginPath(); x.ellipse(0, 0, w * 1.12, h * 1.06, 0, 0, 7); x.fill(); x.save(); x.clip(); const g = x.createLinearGradient(0, -h, 0, h); g.addColorStop(0, '#120a12'); g.addColorStop(0.45, d.eye); g.addColorStop(1, '#ffffff'); x.fillStyle = panda ? '#141418' : g; const ir = f === 'wow' ? 0.72 : 0.95; x.beginPath(); x.ellipse(s * -3, 3, w * ir, h * ir, 0, 0, 7); x.fill(); x.fillStyle = '#0c0710'; x.beginPath(); x.ellipse(s * -3, 0, w * 0.48 * ir, h * 0.5 * ir, 0, 0, 7); x.fill(); x.restore(); x.fillStyle = '#fff'; x.beginPath(); x.ellipse(-10, -h * 0.36, w * 0.32, h * 0.24, -0.4, 0, 7); x.fill(); x.beginPath(); x.ellipse(11, h * 0.36, 5, 7, 0, 0, 7); x.fill();
        if (!panda) { x.strokeStyle = line; x.lineWidth = 11; x.beginPath(); x.ellipse(0, 0, w * 1.12, h * 1.06, 0, Math.PI * 1.08, Math.PI * 1.92); x.stroke(); x.lineWidth = 8; x.beginPath(); x.moveTo(s * w * 1.02, -h * 0.42); x.lineTo(s * (w * 1.02 + 13), -h * 0.62); x.stroke(); } }
      if (d.brow) { x.strokeStyle = d.brow; x.lineWidth = 12; x.beginPath(); const a = f === 'focus' ? 15 : f === 'hurt' ? -13 : f === 'wow' ? -4 : 3, up = f === 'wow' ? -88 : helm ? -58 : -76; x.moveTo(s * 34, up - a * 0.6); x.quadraticCurveTo(0, up - 11 + a * 0.2, s * -26, up + a); x.stroke(); }
      if (!panda && !helm) { x.fillStyle = 'rgba(255,90,90,.33)'; x.beginPath(); x.ellipse(s * 38, 76, 30, 17, 0, 0, 7); x.fill(); } x.restore(); }
    if (!panda) { const my = S * 0.745; x.strokeStyle = '#7a2418'; x.lineWidth = 9; x.beginPath(); if (f === 'happy' || f === 'wow') { x.fillStyle = '#8c1f1f'; if (f === 'happy') { x.moveTo(-34, my - 8); x.quadraticCurveTo(0, my - 2, 34, my - 8); x.quadraticCurveTo(26, my + 40, 0, my + 40); x.quadraticCurveTo(-26, my + 40, -34, my - 8); } else x.ellipse(0, my + 8, 16, 22, 0, 0, 7); x.fill(); x.fillStyle = '#ff8d8d'; x.beginPath(); x.ellipse(0, my + 27, 13, 8, 0, 0, 7); x.fill(); } else if (f === 'hurt') { x.moveTo(-26, my + 10); x.quadraticCurveTo(-13, my - 6, 0, my + 8); x.quadraticCurveTo(13, my + 20, 26, my + 4); x.stroke(); } else if (f === 'focus') { x.moveTo(-20, my + 4); x.lineTo(20, my - 2); x.stroke(); } else { x.arc(0, my - 14, 24, 0.35, Math.PI - 0.35); x.stroke(); } }
    else { x.strokeStyle = '#1b1b20'; x.lineWidth = 7; x.beginPath(); x.arc(0, S * 0.735, 17, 0.3, Math.PI - 0.3); x.stroke(); } x.restore(); });
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.repeat.set(1 / 3, 1 / 2); faceCache.set(d.id, t); return t;
}
const flameGeo = (() => { const g = new THREE.CylinderGeometry(0.0, 1, 1, 20, 10, true); g.translate(0, 0.5, 0); const p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const y = p.getY(i), r = Math.sin(Math.min(1, y * 2.6 + 0.35) * Math.PI / 2) * Math.pow(1 - y, 0.8), a = Math.atan2(p.getZ(i), p.getX(i)); p.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r); } g.rotateX(-Math.PI / 2); return g; })();
function flameMat() { return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { uTime: shared.uTime, uA: { value: new THREE.Color(0x2f8bff) }, uB: { value: new THREE.Color(0xffffff) }, uP: { value: 0 }, uS: { value: Math.random() * 9 } },
  vertexShader: 'varying vec2 vU; varying float vF; uniform float uTime, uS; void main(){ vU = uv; vec3 p = position; float w = -p.z; p.xy *= 1. + .16 * sin(uTime * 46. + w * 9. + uS); vec4 mv = modelViewMatrix * vec4(p, 1.); vec3 n = normalize(normalMatrix * vec3(position.xy + vec2(1e-4), .15)); vF = clamp(abs(dot(n, normalize(-mv.xyz + vec3(1e-5)))), 0.001, 1.); gl_Position = projectionMatrix * mv; }',
  fragmentShader: 'varying vec2 vU; varying float vF; uniform vec3 uA, uB; uniform float uTime, uP, uS; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9, 78.2))) * 43758.5); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); } void main(){ float t = vU.y; float q = n(vec2(vU.x * 9., t * 5. - uTime * 11. + uS)); float a = pow(clamp(vF, .001, 1.), 1.2) * clamp(1. - t, 0., 1.) * smoothstep(0., .05, t + .02) * (.55 + .8 * q); vec3 c = mix(uB, uA, smoothstep(.02, .5, t + (1. - vF) * .35)); gl_FragColor = vec4(c * a * 3.6 * uP, a * uP); }' }); }
const softTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!, g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,.42)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
const glowTex = (() => { const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d')!, d = x.createImageData(S, S); for (let y = 0; y < S; y++) for (let i = 0; i < S; i++) { const r = Math.hypot(i - 63.5, y - 63.5) / 64, a = Math.max(0, 1 - r) ** 2.6; d.data.set([255, 255, 255, a * 255], (y * S + i) * 4); } x.putImageData(d, 0, 0); return new THREE.CanvasTexture(c); })();
export { glowTex };
const beamTex = (() => { const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d')!, d = x.createImageData(128, 256); for (let y = 0; y < 256; y++) for (let i = 0; i < 128; i++) { const v = 1 - y / 255, w = 0.16 + v * 0.8, u = Math.abs(i / 127 * 2 - 1) / w, a = Math.max(0, 1 - u * u) ** 1.4 * Math.min(1, v * 7) * (1 - v) ** 1.2; d.data.set([255, 255, 255, a * 255], (y * 128 + i) * 4); } x.putImageData(d, 0, 0); return new THREE.CanvasTexture(c); })();
function decal(w: number, h: number, t: THREE.Texture, add: boolean, col: number) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, color: col, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.renderOrder = 3; return m; }

export class KartView {
  root = new THREE.Group(); body = new THREE.Group(); kart: Kart | null; model!: Model; mat!: ReturnType<typeof paintMaterial>; dmat!: ReturnType<typeof paintMaterial>;
  wheels: THREE.Object3D[] = []; pivots: THREE.Object3D[] = []; wheelR = [0.3, 0.35]; steer!: THREE.Object3D; key?: THREE.Object3D; exhausts: THREE.Vector3[] = []; flames: { o: THREE.Mesh; m: THREE.ShaderMaterial }[] = [];
  driver = new THREE.Group(); head!: THREE.Object3D; arms: { u: THREE.Mesh; f: THREE.Mesh; s: number }[] = []; faceTex?: THREE.Texture; shoulder = new THREE.Vector3(0.17, 0.315, 0); steerPos = new THREE.Vector3();
  pos = new THREE.Vector3(); yaw = 0; fwd = new THREE.Vector3(0, 0, 1); private nrm = new THREE.Vector3(0, 1, 0);
  roll = new Spring(2.5, 0.34); pitch = new Spring(2.7, 0.36); heave = new Spring(3.4, 0.32); private spin = 0; private stun = 0; private steerA = 0; private flame = 0; private lastV = 0; private acc = 0; private hop = 0;
  face: FaceId = 'idle'; private faceT = 0; private blink = 2; mood: 'race' | 'idle' | 'win' | 'lose' = 'race'; private bubble?: THREE.Mesh; private under?: THREE.Mesh; private beam?: THREE.Mesh; blob!: THREE.Mesh; trick = 0; color; driverIdx; night = false; kartId: string;
  constructor(kart: Kart | null, kartId: string, driverIdx: number, colorIdx: number) { this.kart = kart; this.kartId = kartId; this.driverIdx = driverIdx; this.color = COLORS[colorIdx]; }

  async load(shadow = true) {
    const D = DRIVERS[this.driverIdx], [m, d] = await Promise.all([loadModel('kart_' + this.kartId), loadModel('driver_' + D.id)]); this.model = m; this.root.add(this.body);
    const a = new THREE.Color(this.color.a), b = new THREE.Color(this.color.b); this.mat = paintMaterial(a, b); this.dmat = paintMaterial(a, b); this.dmat.clearcoat = 0.7;
    const add = (g: THREE.BufferGeometry | undefined, p: THREE.Object3D, mt: THREE.Material = this.mat) => { const o = new THREE.Mesh(g, mt); o.castShadow = shadow; o.receiveShadow = true; p.add(o); return o; };
    const at = (n: string) => new THREE.Vector3().setFromMatrixPosition(m[n].matrix);
    add(m.chassis.solid, this.body); if (m.chassis.glass) { const o = add(m.chassis.glass, this.body, glassMaterial); o.castShadow = false; this.soft.push(o); }
    ['wFL', 'wFR', 'wRL', 'wRR'].forEach((n, i) => { const p = at(n), pv = new THREE.Group(), sp = new THREE.Group(); pv.position.copy(p); pv.userData.y = p.y; if (i < 2) this.wheelR[0] = p.y; else this.wheelR[1] = p.y; const w = add(m[i < 2 ? 'wheelF' : 'wheelR'].solid, sp); if (i % 2) w.rotation.y = Math.PI; pv.add(sp); this.root.add(pv); this.pivots.push(pv); this.wheels.push(sp); });
    this.steerPos = at('steer'); this.steer = new THREE.Group(); this.steer.position.copy(this.steerPos); const sw = new THREE.Group(); add(m.steerwheel.solid, sw); this.steer.add(sw); this.body.add(this.steer); this.steer.rotation.x = -1.0;
    if (m.spinkey) { this.key = new THREE.Group(); m.spinkey.matrix.decompose(this.key.position, this.key.quaternion, this.key.scale); this.key.userData.q = this.key.quaternion.clone(); add(m.spinkey.solid, this.key); this.body.add(this.key); }
    for (const n of ['ex0', 'ex1']) if (m[n]) { const p = at(n), fm = flameMat(), o = new THREE.Mesh(flameGeo, fm); o.position.copy(p); o.frustumCulled = false; o.renderOrder = 6; if (this.kartId === 'brick') o.rotation.x = 1.15; this.body.add(o); this.flames.push({ o, m: fm }); this.exhausts.push(p); }
    // driver
    this.driver.position.copy(at('seat')); this.body.add(this.driver); add(d.body.solid, this.driver, this.dmat); this.head = new THREE.Group(); this.head.position.setFromMatrixPosition(d.neck.matrix); this.driver.add(this.head); add(d.head.solid, this.head, this.dmat); if (d.head.glass) { const o = add(d.head.glass, this.head, glassMaterial); o.castShadow = false; this.soft.push(o); } this.shoulder.setFromMatrixPosition(d.shoulder.matrix);
    if (d.head.face) { const t = (this.faceTex = faceTexture(D).clone()), rb = D.id === 'lei'; t.needsUpdate = true; const fm = rb ? new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }) : new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2 }); if (rb) fm.color.setScalar(2.2); patch(fm, 'face' + rb, () => {}); const f = add(d.head.face, this.head, fm); f.castShadow = false; f.renderOrder = 1; this.soft.push(f); }
    for (const s of [1, -1]) this.arms.push({ u: add(d.upper.solid, this.driver, this.dmat), f: add(d.fore.solid, this.driver, this.dmat), s }); if (true) for (const r of this.arms) if (r.s < 0) { r.u.scale.x = -1; r.f.scale.x = -1; }
    this.blob = decal(2.3, 3.3, softTex, false, 0x000000); (this.blob.material as THREE.MeshBasicMaterial).opacity = 0.62; this.blob.position.y = 0.035; this.root.add(this.blob); this.setFace('idle', 0); return this;
  }
  setNight(on: boolean) { this.night = on; if (on && !this.under) { this.under = decal(4.4, 5.6, glowTex, true, 0xffffff); (this.under.material as THREE.MeshBasicMaterial).color.set(this.color.b).lerp(new THREE.Color(this.color.a), 0.5).multiplyScalar(0.9); this.under.position.y = 0.05; this.root.add(this.under); this.beam = decal(9, 17, beamTex, true, 0xffe9c0); (this.beam.material as THREE.MeshBasicMaterial).color.multiplyScalar(0.42); this.beam.position.set(0, 0.06, 9.4); this.beam.rotation.y = Math.PI; this.root.add(this.beam); } }
  setFace(f: FaceId, hold = 0.8) { this.face = f; this.faceT = hold; const i = FACES.indexOf(f); if (this.faceTex) this.faceTex.offset.set((i % 3) / 3, i < 3 ? 0.5 : 0); }
  repaint(c: number) { this.color = COLORS[c]; for (const m of [this.mat, this.dmat]) { m.u.uPaint.value.set(this.color.a); m.u.uPaint2.value.set(this.color.b); } }
  private soft: THREE.Object3D[] = [];
  /** screen-door fade for rivals that get between the camera and the player */
  fade(a: number) { this.mat.u.uFade.value = this.dmat.u.uFade.value = a; const on = a > 0.7; for (const o of this.soft) o.visible = on; if (a < 0.6) for (const f of this.flames) f.o.visible = false; }
  land(p: number) { this.heave.v -= clamp(p * 0.16, 0.3, 2.2); this.pitch.v += clamp(p * 0.06, 0, 0.9); }
  kick(dir: number) { this.roll.v += dir * 1.5; this.heave.v += 0.75; }
  worldPoint(p: THREE.Vector3, out = new THREE.Vector3()) { return this.body.localToWorld(out.copy(p)); }

  /** alpha: interpolation between the last two fixed steps */
  update(dt: number, alpha: number) {
    const k = this.kart, T = shared.uTime.value;
    if (k) {
      this.pos.lerpVectors(k.prevPos, k.pos, alpha); this.yaw = k.prevYaw + wrapAngle(k.yaw - k.prevYaw) * alpha; this.fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      this.nrm.lerp(k.grounded ? k.nrm : new THREE.Vector3(0, 1, 0), damp(k.grounded ? 16 : 2.5, dt)).normalize();
      if (k.stun > 0) this.stun += (k.stunKind === 'spin' ? 11 : k.stunKind === 'launch' ? 8.5 : 2.2) * dt; else { this.stun = wrapAngle(this.stun); this.stun *= Math.exp(-9 * dt); }
      const tw = k.trick > 0 ? (1 - k.trick / 0.55) * Math.PI * 2 : 0; const lift = k.stun > 0 && k.stunKind === 'trap' ? 0.55 + Math.sin(T * 5) * 0.12 : 0; this.hop = lerp(this.hop, lift, damp(6, dt));
      this.root.position.copy(this.pos); this.root.position.y += this.hop; const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.nrm); this.root.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw + this.stun + tw).premultiply(q);
      const v = k.speed, a = clamp((v - this.lastV) / Math.max(dt, 1e-3), -40, 60); this.lastV = v; this.acc = lerp(this.acc, a, damp(9, dt)); const st = k.input.steer, dr = k.drifting ? k.driftDir : 0;
      const rt = k.grounded ? clamp(-k.yawVel * Math.abs(v) * 0.0030, -0.10, 0.10) * (k.drifting ? 0 : 1) - dr * clamp(Math.abs(k.slip) * 0.16, 0, 0.125) : st * 0.12; const pt = k.grounded ? clamp(-this.acc * 0.0026, -0.10, 0.06) - (k.bigBoost ? 0.05 : 0) : clamp(-k.vel.y * 0.022, -0.2, 0.22);
      this.roll.step(rt, dt); this.pitch.step(pt, dt); this.heave.step(k.grounded ? 0 : 0.05, dt); const buzz = k.grounded ? (k.offroad ? 0.022 : 0.0035) * clamp01(Math.abs(v) / 20) : 0;
      this.body.rotation.set(this.pitch.x, 0, this.roll.x); this.body.position.set(0, this.heave.x * 0.16 + (Math.random() - 0.5) * buzz + Math.abs(this.roll.x) * 0.12, 0);
      this.steerA = lerp(this.steerA, k.drifting ? -dr * clamp(Math.abs(k.slip) * 0.75, 0, 0.55) + st * 0.22 : st * 0.42, damp(18, dt)); this.spin += v * dt;
      this.wheels.forEach((w, i) => { w.rotation.x = this.spin / this.wheelR[i < 2 ? 0 : 1] * (k.stun > 0 ? 0.3 : 1) + (i > 1 && k.boosting ? T * 6 : 0); if (i < 2) this.pivots[i].rotation.y = -this.steerA; const side = i % 2 ? -1 : 1, fr = i < 2 ? 1 : -1; this.pivots[i].position.y = this.pivots[i].userData.y - (k.grounded ? 0 : 0.07) + (k.grounded ? clamp(this.roll.x * side * -0.12 + this.pitch.x * fr * 0.0, -0.03, 0.04) * 0 : 0) + (Math.random() - 0.5) * buzz * 0.7; });
      const b = k.boosts, tgt = b.nitro > 0 || b.item > 0 ? 1.35 : b.pad > 0 || b.start > 0 ? 1.05 : b.mini > 0 || b.trick > 0 ? 0.8 : k.input.throttle > 0 && k.control ? 0.14 : k.miniWindow > 0 ? 0.3 : 0.0; this.flame = lerp(this.flame, tgt, damp(tgt > this.flame ? 26 : 8, dt));
      const hot = b.nitro > 0 || b.item > 0 ? [0x1f7bff, 0xd8f2ff] : b.mini > 0 ? [0x19c8ff, 0xf0ffff] : [0xff5a10, 0xfff0b0]; if (k.cw > 0) { hot[0] = 0xb43cff; hot[1] = 0xffe0ff; }
      for (const f of this.flames) { const s = this.flame, r = 0.11 + s * 0.085; f.o.visible = s > 0.03; f.o.scale.set(r, r, s * 1.35 * (0.88 + Math.random() * 0.24)); f.m.uniforms.uA.value.lerp(new THREE.Color(hot[0]), damp(20, dt)); f.m.uniforms.uB.value.lerp(new THREE.Color(hot[1]), damp(20, dt)); f.m.uniforms.uP.value = Math.min(1.2, s * 1.5); }
      this.mat.u.uTail.value = lerp(this.mat.u.uTail.value, k.input.throttle < 0 ? 1.4 : this.night ? 0.5 : 0.05, damp(14, dt)); this.mat.u.uGlow.value = this.night ? 1.0 : 0.6; this.mat.u.uFlash.value = this.dmat.u.uFlash.value = k.invuln > 0 && k.stun <= 0 && Math.floor(T * 14) % 2 ? 0.18 : 0; (this.blob.material as THREE.MeshBasicMaterial).opacity = k.grounded ? 0.62 : 0.0;
      if (this.key) this.key.quaternion.copy(this.key.userData.q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), this.spin * 0.35));
      this.shieldFx(k.shield > 0 ? 1 : k.stun > 0 && k.stunKind === 'trap' ? 2 : 0, T);
      this.pose(dt, T, st, k.drifting ? dr : 0, clamp01(v / 30), !k.grounded);
    } else { this.roll.step(Math.sin(T * 1.1) * 0.004, dt); this.body.position.y = Math.sin(T * 17) * 0.0012; this.pose(dt, T, Math.sin(T * 0.7) * 0.12, 0, 0, false); this.mat.u.uTail.value = 0.35; for (const f of this.flames) f.o.visible = false; }
    this.faceT -= dt; this.blink -= dt; if (this.faceT <= 0) { if (this.blink < 0) { this.setFace('blink', 0.13); this.blink = 1.6 + Math.random() * 3.2; } else { const w: FaceId = this.mood === 'win' ? 'happy' : this.mood === 'lose' ? 'hurt' : k && k.stun > 0 ? 'hurt' : k && k.bigBoost ? 'wow' : k && k.drifting ? 'focus' : 'idle'; if (w !== this.face) this.setFace(w, 0.1); } }
  }
  private pose(dt: number, T: number, st: number, dr: number, sp: number, air: boolean) {
    const D = this.driver, turn = st * 0.10 + dr * 0.16; D.rotation.z = lerp(D.rotation.z, turn, damp(9, dt)); D.rotation.x = lerp(D.rotation.x, air ? -0.10 : clamp(-this.acc * 0.0035, -0.13, 0.1), damp(7, dt)); D.rotation.y = lerp(D.rotation.y, -st * 0.06, damp(8, dt));
    const h = this.head.rotation, win = this.mood === 'win'; h.y = lerp(h.y, win ? Math.sin(T * 3) * 0.3 : this.mood === 'idle' ? Math.sin(T * 0.6) * 0.35 : -(st * 0.32 + dr * 0.42), damp(8, dt)); h.z = lerp(h.z, -turn * 0.7 + (win ? Math.sin(T * 6) * 0.12 : 0), damp(8, dt)); h.x = Math.sin(T * 13 + this.driverIdx) * 0.012 * sp + (win ? -0.12 : 0) - this.pitch.x * 0.7;
    (this.steer.children[0] as THREE.Object3D).rotation.y = -this.steerA * 2.2 - (this.kart ? 0 : st);
    const rot = -(this.steer.children[0] as THREE.Object3D).rotation.y, E = new THREE.Euler(-1.0, 0, 0), up = 0.18, fo = 0.2;
    for (const a of this.arms) {
      const sh = new THREE.Vector3(this.shoulder.x * a.s, this.shoulder.y, this.shoulder.z); let hand: THREE.Vector3;
      if (win && a.s > 0) hand = new THREE.Vector3(0.3 + Math.sin(T * 9) * 0.07, 0.66, 0.05); else if (win) hand = new THREE.Vector3(-0.29, 0.62 + Math.abs(Math.sin(T * 7)) * 0.05, 0.06);
      else if (air && this.kart?.tricked && a.s > 0) hand = new THREE.Vector3(0.33, 0.62, 0.0); else hand = new THREE.Vector3(Math.cos(rot) * 0.137 * a.s, 0, Math.sin(rot) * 0.137 * a.s).applyEuler(E).add(this.steerPos).sub(D.position).add(new THREE.Vector3(0, 0.012, -0.02));
      const d = hand.clone().sub(sh); let L = d.length(); const mx = up + fo - 0.004; if (L > mx) { hand = sh.clone().addScaledVector(d, mx / L); d.copy(hand).sub(sh); L = mx; } d.divideScalar(L); const x = (up * up - fo * fo + L * L) / (2 * L), hh = Math.sqrt(Math.max(0, up * up - x * x)), pole = new THREE.Vector3(a.s * 0.8, -0.8, -0.25); pole.addScaledVector(d, -pole.dot(d)).normalize(); const el = sh.clone().addScaledVector(d, x).addScaledVector(pole, hh), dn = new THREE.Vector3(0, -1, 0);
      a.u.position.copy(sh); a.u.quaternion.setFromUnitVectors(dn, el.clone().sub(sh).normalize()); a.f.position.copy(el); a.f.quaternion.setFromUnitVectors(dn, hand.clone().sub(el).normalize());
    }
  }
  private shieldFx(mode: number, T: number) {
    if (!mode) { if (this.bubble) this.bubble.visible = false; return; }
    if (!this.bubble) { this.bubble = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: shared.uTime, uC: { value: new THREE.Color() } }, vertexShader: 'varying vec3 vN, vV, vP; void main(){ vP = position; vec4 m = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-m.xyz); gl_Position = projectionMatrix * m; }', fragmentShader: 'varying vec3 vN, vV, vP; uniform vec3 uC; uniform float uTime; void main(){ float f = pow(1. - abs(dot(vN, vV)), 2.2); float h = abs(sin(vP.y * 9. + uTime * 3.)) * abs(sin((vP.x + vP.z) * 7. - uTime * 2.)); gl_FragColor = vec4(uC * (f * 2.4 + .10 + pow(h, 8.) * .5), 1.); }' })); this.bubble.position.y = 0.65; this.bubble.renderOrder = 7; this.root.add(this.bubble); }
    this.bubble.visible = true; (this.bubble.material as THREE.ShaderMaterial).uniforms.uC.value.set(mode === 1 ? 0xffb82a : 0x2fa8ff); this.bubble.scale.set(1.5, 1.35, 1.9).multiplyScalar(1 + Math.sin(T * 5) * 0.025);
  }
}
