import * as THREE from 'three';
import type { Race } from '../sim/race.ts';
import { glassMaterial, loadModel, patch, propMaterial, shared } from './materials.ts';
import type { Model } from './materials.ts';
import type { Fx } from './fx.ts';
export class ItemView {
  g = new THREE.Group(); m!: Model; race: Race; private ins: THREE.InstancedMesh[] = []; private dyn = new Map<number, THREE.Object3D>(); private zoneMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: shared.uTime }, vertexShader: 'varying vec3 vN, vV, vP; void main(){ vP = position; vec4 m = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-m.xyz); gl_Position = projectionMatrix * m; }', fragmentShader: 'varying vec3 vN, vV, vP; uniform float uTime; void main(){ float f = pow(1. - abs(dot(vN, vV)), 1.8); float w = .5 + .5 * sin(vP.y * 9. - uTime * 6. + vP.x * 5.); gl_FragColor = vec4(mix(vec3(.05, .4, 1.), vec3(.8, .97, 1.), f + w * .15) * 1.3, .32 + f * .6); }' });
  constructor(r: Race) { this.race = r; }
  async load() { this.m = await loadModel('items'); const n = this.race.boxes.length; if (!n) return this; const gl = new THREE.MeshPhysicalMaterial({ color: 0x2f9bff, roughness: 0.05, transparent: true, opacity: 0.42, envMapIntensity: 2, emissive: 0x1050ff, emissiveIntensity: 0.35, depthWrite: false }); patch(gl, 'boxglass', () => {}); for (const [g, mt] of [[this.m.box_frame.solid!, propMaterial()], [this.m.box_mark.solid!, propMaterial()], [this.m.box_glass.glass!, gl]] as [THREE.BufferGeometry, THREE.Material][]) { const o = new THREE.InstancedMesh(g, mt, n); o.frustumCulled = false; o.castShadow = mt !== gl; o.renderOrder = mt === gl ? 5 : 0; this.ins.push(o); this.g.add(o); } return this; }
  update(dt: number, fx: Fx) {
    const T = shared.uTime.value, R = this.race, M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    R.boxes.forEach((b, i) => { const s = b.cd > 0 ? Math.max(0, 1 - b.cd * 4) : 1, p = b.pos.clone(); p.y += Math.sin(T * 2.2 + i) * 0.13; this.ins.forEach((o, k) => { q.setFromEuler(k === 1 ? e.set(0, -T * 2.4 + i, 0) : e.set(T * 0.7 + i, T * 1.1 + i, 0.6)); M.compose(p, q, new THREE.Vector3(s, s, s).multiplyScalar(k === 1 ? 1.15 : 1)); o.setMatrixAt(i, M); }); }); for (const o of this.ins) o.instanceMatrix.needsUpdate = true;
    const live = new Set<number>(); const get = (id: number, mk: () => THREE.Object3D) => { live.add(id); let o = this.dyn.get(id); if (!o) { this.dyn.set(id, o = mk()); this.g.add(o); } return o; }; const solid = (n: string, s: number) => () => { const g = new THREE.Group(), o = new THREE.Mesh(this.m[n].solid, propMaterial()); o.castShadow = true; g.add(o); if (this.m[n].glass) g.add(new THREE.Mesh(this.m[n].glass, glassMaterial)); g.scale.setScalar(s); return g; };
    for (const m of R.missiles) { const o = get(m.id, solid('missile', 1.5)); o.position.copy(m.pos); o.rotation.order = 'YXZ'; o.rotation.set(Math.PI / 2, m.yaw, 0); o.children[0].rotation.y = T * 9; const b = m.pos.clone().add(new THREE.Vector3(-Math.sin(m.yaw), 0, -Math.cos(m.yaw))); fx.flash(b, 0xff8a20, 0.42, 0.16, 3); if (Math.random() < 0.7) fx.dust(b, new THREE.Color(0xd8d8dc), 1, 0.4, 0.24, 0.5); }
    for (const b of R.bombs) { const o = get(b.id, solid('bomb', 1.35)); o.position.copy(b.pos); o.rotation.x += dt * 7; }
    for (const b of R.bananas) { const o = get(b.id, solid('banana', 1.25)); o.position.copy(b.pos); }
    for (const z of R.zones) { const o = get(z.id, () => { const x = new THREE.Mesh(new THREE.SphereGeometry(4.3, 40, 20, 0, 6.2832, 0, 1.5708), this.zoneMat); x.renderOrder = 6; return x; }); o.position.copy(z.pos); const s = Math.min(1, (2.6 - z.t) * 6) * Math.min(1, z.t * 4); o.scale.set(s, s * 0.75, s); }
    for (const [id, o] of this.dyn) if (!live.has(id)) { o.removeFromParent(); this.dyn.delete(id); }
  }
}
