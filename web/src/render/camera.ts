import * as THREE from 'three';
import { Spring, clamp, clamp01, damp, lerp, smooth, wrapAngle } from '../core/math.ts';
import type { Track, Loc } from '../track/track.ts';
import type { KartView } from './kartview.ts';

/** Chase camera: follows the course rather than the nose, so a drift shows the kart's flank and the road ahead. Rigidly tied to the kart position (no lag jitter); only angles, distance and FOV are eased. */
export class ChaseCam {
  cam: THREE.PerspectiveCamera; yaw = 0; y = 0; dist = new Spring(1.1, 0.9); fov = 62; roll = 0; shake = 0; side = 0; back = false; blur = 0; chroma = 0; lines = 0; private kick = 0; private loc: Loc = { i: -1, u: 0, s: 0, lat: 0 }; private pitchKick = new Spring(2.2, 0.5); mode = 0; private orbit = 0;
  constructor(cam: THREE.PerspectiveCamera) { this.cam = cam; this.dist.x = 4.6; }
  snap(v: KartView) { this.yaw = v.yaw; this.y = v.pos.y; this.loc.i = -1; this.dist.x = 4.6; this.dist.v = 0; }
  bump(s: number) { this.shake = Math.max(this.shake, s); }
  boost(k: number) { this.kick = Math.max(this.kick, k); this.dist.v += k * 9; }
  land(p: number) { this.pitchKick.v -= clamp(p * 0.03, 0, 0.4); this.bump(clamp(p * 0.012, 0, 0.2)); }
  update(dt: number, v: KartView, track: Track, finish = false) {
    const k = v.kart!, sp = clamp01(Math.abs(k.speed) / k.spec.top), big = k.bigBoost, T = track;
    if (finish) { this.orbit += dt * 0.5; const a = v.yaw + 2.5 + this.orbit, d = 5.2; this.place(v, a, d, 1.5, 48, 0, T, dt, 0.55); this.cam.rotateY(0.30 * Math.min(1, this.orbit * 1.5)); this.blur = lerp(this.blur, 0, damp(4, dt)); this.chroma = this.lines = 0; return; }
    let want = v.yaw; if (k.stun > 0) want = this.yaw; else if (k.speed > 4) want = v.yaw + wrapAngle(k.course - v.yaw) * (k.drifting ? 0.70 : 0.45);
    this.yaw += wrapAngle(want - this.yaw) * damp(k.drifting ? 6.2 : 8.5, dt); if (this.back) { this.place(v, v.yaw + Math.PI, 4.8, 1.8, 66, 0, T, dt); return; }
    const near = this.mode === 1; this.dist.step((near ? 3.5 : 4.55) + sp * 0.55 + (big ? 0.75 : 0) + (k.boosts.mini > 0 ? 0.3 : 0), dt); this.kick = lerp(this.kick, 0, damp(3.2, dt));
    this.fov = lerp(this.fov, lerp(60, 72, sp * sp) + (big ? 13 : k.boosts.mini > 0 ? 5 : 0) + this.kick * 6, damp(big ? 7 : 3.5, dt));
    const turn = k.drifting ? -k.driftDir * clamp(Math.abs(k.slip) * 0.055, 0, 0.045) : -k.yawVel * sp * 0.016; this.roll = lerp(this.roll, turn, damp(5, dt)); this.side = lerp(this.side, k.drifting ? k.driftDir * 0.55 : k.yawVel * 0.3 * sp, damp(3.5, dt));
    this.blur = lerp(this.blur, big ? 1 : clamp01(sp - 0.8) * 1.0 + (k.boosts.mini > 0 ? 0.3 : 0), damp(6, dt)); this.chroma = lerp(this.chroma, big ? 1 : 0, damp(5, dt)); this.lines = lerp(this.lines, big ? 1 : k.draft * 0.4, damp(7, dt));
    this.place(v, this.yaw, this.dist.x, near ? 1.45 : 1.95 - sp * 0.12, this.fov, this.roll, T, dt, 1.0, big ? 0.012 : 0);
  }
  private place(v: KartView, yaw: number, d: number, h: number, fov: number, roll: number, T: Track, dt: number, look = 1.0, rumble = 0) {
    const k = v.kart!, p = v.pos, f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), r = new THREE.Vector3(-Math.cos(yaw), 0, Math.sin(yaw)); this.y = Math.abs(p.y - this.y) > 6 ? p.y : lerp(this.y, p.y, damp(k.grounded ? 15 : 7, dt)); this.pitchKick.step(0, dt);
    const c = new THREE.Vector3(p.x - f.x * d, this.y + h, p.z - f.z * d).addScaledVector(r, -this.side * 0.4); T.locate(c.x, c.z, this.loc.i < 0 ? -1 : this.loc.i, this.loc); if (this.loc.i < 0) this.loc.i = 0;
    const lim = T.wall - 0.15, R = T.flatRight[this.loc.i]; if (Math.abs(this.loc.lat) > lim) { const o = Math.sign(this.loc.lat) * (Math.abs(this.loc.lat) - lim); c.x -= R.x * o; c.z -= R.z * o; this.loc.lat -= o; } c.y = Math.max(c.y, T.height(this.loc) - T.ramp(this.loc.s) + 0.85);
    this.shake = Math.max(0, this.shake - dt * 1.1); const s = this.shake * this.shake * 1.6 + rumble, t = performance.now() * 0.001; c.x += Math.sin(t * 71) * s; c.y += Math.sin(t * 83 + 1) * s; const g = new THREE.Vector3(p.x + f.x * 3.2, this.y + look + 0.12 * (d - 4.5) + this.pitchKick.x, p.z + f.z * 3.2).addScaledVector(r, this.side * 0.75);
    this.cam.position.copy(c); this.cam.up.set(0, 1, 0); this.cam.lookAt(g); this.cam.rotateZ(roll + Math.sin(t * 59) * s * 0.3); if (Math.abs(this.cam.fov - fov) > 0.01) { this.cam.fov = fov; this.cam.updateProjectionMatrix(); }
  }
  /** three-shot opener; returns the blend into the chase view */
  intro(t: number, len: number, v: KartView, track: Track, dt: number) {
    const T = track, a = len * 0.36, b = len * 0.68, set = (p: THREE.Vector3, l: THREE.Vector3, fov: number) => { this.cam.position.copy(p); this.cam.up.set(0, 1, 0); this.cam.lookAt(l); this.cam.fov = fov; this.cam.updateProjectionMatrix(); };
    if (t < a) { const u = t / a, i = T.n * ({ forest: 0.50, snow: 0.70, city: 0.52 } as Record<string, number>)[T.def.id] + u * 34, p = T.point(i, lerp(-9, 5, u), 13 - u * 5); set(p, T.point(i + 34, 0, 1), 58); }
    else if (t < b) { const u = (t - a) / (b - a), p = T.point(T.n - 42 + u * 26, lerp(8.6, 7.6, u), 1.2 + u * 0.7), l = T.point(T.n - 12 + u * 8, -1, 1.0); set(p, l, 46); }
    else { const u = smooth(0, 1, (t - b) / (len - b)); this.snap(v); this.update(dt, v, T); const e = this.cam.position.clone(), q = this.cam.quaternion.clone(), y = v.yaw + lerp(2.4, 0, u); if (u < 1) { const d = lerp(4.2, 4.6, u), p = new THREE.Vector3(v.pos.x - Math.sin(y) * d, v.pos.y + lerp(0.9, 1.95, u), v.pos.z - Math.cos(y) * d); this.cam.position.copy(p); this.cam.lookAt(v.pos.x, v.pos.y + lerp(0.7, 1.0, u), v.pos.z); const w = smooth(0.6, 1, u); this.cam.position.lerp(e, w); this.cam.quaternion.slerp(q, w); } }
  }
}
