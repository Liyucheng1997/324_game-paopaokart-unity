import { Vector3 } from 'three';
import { DEG, clamp, clamp01, damp, lerp, moveTo, wrapAngle } from '../core/math.ts';
import type { Track, Loc } from '../track/track.ts';

export type BoostKind = 'nitro' | 'mini' | 'pad' | 'start' | 'item' | 'trick';
export type HitKind = 'spin' | 'trap' | 'launch';

export interface KartSpec {
  id: string; name: string; blurb: string;
  top: number; accel: number; turn: number; drift: number; charge: number; boost: number; weight: number;
  bars: [number, number, number, number];
}
export const KARTS: KartSpec[] = [
  { id: 'comet', name: '彗星', blurb: '均衡全能的经典开轮车', top: 31.0, accel: 1.0, turn: 1.0, drift: 1.0, charge: 1.0, boost: 1.0, weight: 1.0, bars: [4, 3, 4, 4] },
  { id: 'bubble', name: '泡泡', blurb: '起步飞快、灵活好上手', top: 30.4, accel: 1.18, turn: 1.12, drift: 1.05, charge: 1.03, boost: 0.97, weight: 0.85, bars: [3, 5, 5, 3] },
  { id: 'arrow', name: '银箭', blurb: '极速最高，吃线路和技术', top: 31.8, accel: 0.93, turn: 0.95, drift: 0.96, charge: 0.98, boost: 1.05, weight: 0.95, bars: [5, 2, 3, 4] },
  { id: 'brick', name: '铁牛', blurb: '重型越野，漂移集气王', top: 30.7, accel: 0.97, turn: 0.98, drift: 1.1, charge: 1.2, boost: 1.03, weight: 1.35, bars: [3, 3, 3, 5] },
];

export interface KartInput { throttle: number; steer: number; drift: boolean; }
export type KartEvent =
  | { t: 'boost'; kind: BoostKind; combo: number } | { t: 'cw' } | { t: 'drift' } | { t: 'driftEnd'; time: number }
  | { t: 'wall'; power: number; x: number; y: number; z: number; nx: number; nz: number } | { t: 'bump'; power: number }
  | { t: 'air' } | { t: 'land'; power: number } | { t: 'tank' } | { t: 'hit'; kind: HitKind } | { t: 'block' } | { t: 'trick' };

const GRAVITY = 27;
/** top-speed bonus of each boost, as a fraction of base top speed */
const BOOST: Record<BoostKind, { add: number; time: number; kick: number }> = {
  nitro: { add: 0.38, time: 2.0, kick: 4.0 }, item: { add: 0.38, time: 1.7, kick: 4.0 }, pad: { add: 0.32, time: 1.0, kick: 4.5 },
  start: { add: 0.28, time: 1.3, kick: 7.0 }, mini: { add: 0.17, time: 0.75, kick: 3.6 }, trick: { add: 0.2, time: 0.8, kick: 3.0 },
};

/**
 * Arcade kart. The heart of the handling is that heading (where the nose points) and course
 * (where the kart travels) are separate: a drift swings the nose out on a damped spring while
 * the course bends with a speed-dependent lateral force, and releasing the drift lets the course
 * snap to the nose - so an exit fires the kart where it is pointing.
 */
export class Kart {
  spec: KartSpec; track: Track; isPlayer = false; name = ''; id = 0;
  pos = new Vector3(); vel = new Vector3(); yaw = 0;
  prevPos = new Vector3(); prevYaw = 0;
  loc: Loc = { i: -1, u: 0, s: 0, lat: 0 };
  nrm = new Vector3(0, 1, 0);
  input: KartInput = { throttle: 0, steer: 0, drift: false };
  events: KartEvent[] = [];
  control = false; speedMul = 1; charging = true; grip = 1;

  speed = 0;              // signed, along course
  slip = 0;               // rad, + = nose right of course
  slipVel = 0; yawVel = 0; steerVis = 0;
  grounded = true; airTime = 0; offroad = false;
  drifting = false; releasing = false; driftDir = 0; driftTime = 0; driftPeak = 0; driftGain = 0;
  charge = 0; tanks = 0; maxTanks = 2;
  boosts: Record<BoostKind, number> = { nitro: 0, item: 0, pad: 0, start: 0, mini: 0, trick: 0 };
  miniWindow = 0; miniBuffer = 0; combo = 0; comboTimer = 0; cw = 0;
  draft = 0; shield = 0; stun = 0; stunKind: HitKind = 'spin'; invuln = 0; magnet = 0;
  trick = 0; tricked = false; wallTimer = 0; realign = 0;
  private lastPress = -9; private padCd = 0; time = 0; private driftWasHeld = false; private driftBuf = 0;
  stat = { drifts: 0, minis: 0, nitros: 0, walls: 0, cw: 0, top: 0 };

  constructor(track: Track, spec: KartSpec) { this.track = track; this.spec = spec; }

  place(x: number, y: number, z: number, yaw: number, hint = -1) {
    this.pos.set(x, y, z); this.prevPos.copy(this.pos); this.yaw = this.prevYaw = yaw; this.vel.set(0, 0, 0);
    this.speed = this.slip = this.slipVel = this.yawVel = 0; this.drifting = this.releasing = false;
    for (const k in this.boosts) this.boosts[k as BoostKind] = 0;
    this.stun = 0; this.grounded = false; this.airTime = 0; this.miniWindow = 0;
    this.track.locate(x, z, hint, this.loc);
  }

  // ---------------------------------------------------------------- actions
  /** fresh throttle press: triggers a mini boost inside the window (buffered a little either side) */
  pressThrottle() { this.lastPress = this.time; this.miniBuffer = 0.16; }
  fireNitro() {
    if (this.tanks <= 0 || !this.control || this.stun > 0) return false;
    this.tanks--; this.stat.nitros++; this.addBoost('nitro'); return true;
  }
  addBoost(kind: BoostKind, scale = 1) {
    const b = BOOST[kind];
    const other = kind === 'mini' ? this.boosts.nitro + this.boosts.item : kind === 'nitro' ? this.boosts.mini : 0;
    if (other > 0 && this.cw <= 0) { this.cw = 1.1; this.stat.cw++; this.events.push({ t: 'cw' }); }
    if (kind === 'mini') { this.combo = this.comboTimer > 0 ? Math.min(this.combo + 1, 9) : 1; this.comboTimer = 3.0; this.stat.minis++; }
    this.boosts[kind] = Math.max(this.boosts[kind], b.time * scale);
    const top = this.boostTop(); if (this.speed < top) this.speed = Math.min(top, this.speed + b.kick);
    this.applyCourse();
    this.events.push({ t: 'boost', kind, combo: this.combo });
  }
  get boosting() { const b = this.boosts; return b.nitro > 0 || b.item > 0 || b.pad > 0 || b.start > 0 || b.mini > 0 || b.trick > 0; }
  get bigBoost() { const b = this.boosts; return b.nitro > 0 || b.item > 0 || b.pad > 0 || b.start > 0; }
  boostTop() {
    let max = 0, sum = 0;
    for (const k in this.boosts) if (this.boosts[k as BoostKind] > 0) { const a = BOOST[k as BoostKind].add; max = Math.max(max, a); sum += a; }
    const combo = this.boosts.mini > 0 ? Math.min(this.combo - 1, 3) * 0.015 : 0;
    return this.spec.top * this.speedMul * (1 + (max + (sum - max) * 0.3 + (this.cw > 0 ? 0.06 : 0) + combo) * this.spec.boost + this.draft * 0.07);
  }
  startBoostCheck() {
    const dt = this.time - this.lastPress;
    if (this.input.throttle > 0.5 && dt < 0.32) { this.addBoost('start'); return true; }
    return false;
  }
  hit(kind: HitKind) {
    if (this.invuln > 0) return false;
    if (this.shield > 0) { this.shield = 0; this.invuln = 0.6; this.events.push({ t: 'block' }); return false; }
    this.endDrift(true); this.miniWindow = 0; this.stunKind = kind;
    this.stun = kind === 'spin' ? 1.15 : kind === 'trap' ? 1.6 : 1.45;
    if (kind === 'launch') { this.vel.y = 9; this.grounded = false; this.speed *= 0.4; }
    for (const k in this.boosts) this.boosts[k as BoostKind] = 0;
    this.invuln = this.stun + 1.2; this.applyCourse(); this.events.push({ t: 'hit', kind }); return true;
  }
  private endDrift(silent = false) {
    if (!this.drifting) return;
    if (!silent) this.events.push({ t: 'driftEnd', time: this.driftTime });
    this.drifting = this.releasing = false; this.driftTime = 0; this.driftPeak = 0;
  }
  private addCharge(a: number) {
    if (this.tanks >= this.maxTanks) { this.charge = Math.min(1, this.charge + a); return; }
    this.charge += a;
    if (this.charge >= 1) { this.tanks++; this.charge = this.tanks >= this.maxTanks ? 0 : this.charge - 1; this.events.push({ t: 'tank' }); }
  }

  get course() { return this.yaw + this.slip; }
  private applyCourse(c = this.yaw + this.slip) { this.vel.x = Math.sin(c) * this.speed; this.vel.z = Math.cos(c) * this.speed; }

  /** max yaw rate (rad/s) without drifting: agile when slow, tyre-limited when fast */
  gripYaw(v: number) { v = Math.abs(v); return Math.min(2.5 * this.spec.turn * clamp01(v / 5), (29 * this.spec.turn * this.grip) / Math.max(v, 1)); }

  // ---------------------------------------------------------------- simulation
  step(dt: number) {
    const T = this.track, L = this.loc, sp = this.spec;
    this.prevPos.copy(this.pos); this.prevYaw = this.yaw; this.time += dt;
    const dec = (v: number) => (v > 0 ? Math.max(0, v - dt) : v);
    this.invuln = dec(this.invuln); this.shield = dec(this.shield); this.miniWindow = dec(this.miniWindow); this.miniBuffer = dec(this.miniBuffer);
    this.cw = dec(this.cw); this.padCd = dec(this.padCd); this.magnet = dec(this.magnet); this.trick = dec(this.trick); this.wallTimer = dec(this.wallTimer);
    if (this.stun > 0) this.stun = dec(this.stun);
    if (this.comboTimer > 0) { this.comboTimer = dec(this.comboTimer); if (!this.comboTimer) this.combo = 0; }
    for (const k in this.boosts) this.boosts[k as BoostKind] = dec(this.boosts[k as BoostKind]);

    const ctl = this.control && this.stun <= 0;
    const th = ctl ? this.input.throttle : 0, st = ctl ? clamp(this.input.steer, -1, 1) : 0, held = ctl && this.input.drift;
    if (held && !this.driftWasHeld) this.driftBuf = 0.18; else this.driftBuf = dec(this.driftBuf);
    const driftPress = held && !this.driftWasHeld; this.driftWasHeld = held;

    if (this.realign > 0) { this.realign = dec(this.realign); const da = wrapAngle(T.yawAt(L.i) - this.yaw), d = clamp(da, -5.5 * dt, 5.5 * dt); this.yaw += d }
    // decode course from velocity (collisions edit velocity directly)
    let spd = Math.hypot(this.vel.x, this.vel.z), course = this.yaw;
    if (spd > 0.4) {
      course = Math.atan2(this.vel.x, this.vel.z);
      if (Math.abs(wrapAngle(course - this.yaw)) > 1.75 && !this.drifting) { course = wrapAngle(course + Math.PI); spd = -spd; }
      this.slip = clamp(wrapAngle(course - this.yaw), -1.3, 1.3);
    } else this.slip = moveTo(this.slip, 0, 4 * dt);
    this.speed = spd;

    if (this.grounded) this.ground(dt, th, st, held, driftPress, course);
    else {
      // air: keep the arc, allow a little nose control, tap drift for a trick
      this.airTime += dt;
      this.yawVel = lerp(this.yawVel, st * 1.1, damp(5, dt)); this.yaw -= this.yawVel * dt;
      const c = course - st * 0.35 * dt; this.applyCourse(c);
      if (driftPress && !this.tricked && this.airTime > 0.06) { this.tricked = true; this.trick = 0.55; this.events.push({ t: 'trick' }); }
      this.vel.y -= GRAVITY * dt;
    }

    // ---- integrate
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt; this.pos.y += this.vel.y * dt;
    T.locate(this.pos.x, this.pos.z, L.i, L);

    // ---- walls (analytic corridor)
    const lim = T.wall - 0.95;
    if (Math.abs(L.lat) > lim) {
      const side = Math.sign(L.lat), r = T.flatRight[L.i], over = Math.abs(L.lat) - lim;
      this.pos.x -= r.x * side * over; this.pos.z -= r.z * side * over; L.lat = side * lim;
      const vn = (this.vel.x * r.x + this.vel.z * r.z) * side;
      if (vn > 0) {
        const total = Math.hypot(this.vel.x, this.vel.z), sin = clamp01(vn / Math.max(total, 1));
        let tx = this.vel.x - r.x * side * vn, tz = this.vel.z - r.z * side * vn;
        const F = T.fwd[L.i], fwdSp = tx * F.x + tz * F.z, nose = wrapAngle(T.yawAt(L.i) - this.yaw);
        // over-rotated into the barrier: bounce out facing down the road instead of rolling backwards
        if (vn > 4 && this.input.throttle >= 0 && Math.abs(nose) > 0.5) { this.realign = 0.45; if (fwdSp < 4) { const q = Math.max(6, Math.abs(fwdSp) * 0.5); tx = F.x * q; tz = F.z * q; this.yaw += nose * 0.45; } }
        const keep = 1 - 0.5 * sin * sin - 0.05 * sin, bounce = vn > 2.5 ? 0.22 * vn + 0.8 : 0;
        this.vel.x = tx * keep - r.x * side * bounce; this.vel.z = tz * keep - r.z * side * bounce;
        if (vn > 1.6 && this.wallTimer <= 0) {
          this.wallTimer = 0.18; if (vn > 5) this.stat.walls++;
          this.events.push({ t: 'wall', power: vn, x: this.pos.x + r.x * side * 0.9, y: this.pos.y + 0.5, z: this.pos.z + r.z * side * 0.9, nx: -r.x * side, nz: -r.z * side });
        }
        if (vn > 8) this.endDrift(true);
        // glancing contact: help the nose slide back along the wall
        const da = nose;
        if (Math.abs(da) < 1.9 && Math.sign(-da) !== -side) this.yaw += da * (this.drifting ? 0.03 : 0.1);
      }
    }
    this.offroad = Math.abs(L.lat) > T.half + 1.1;

    // ---- vertical
    const h = T.height(L, this.nrm), gap = this.pos.y - h;
    if (this.grounded) {
      if (gap < 0.32) {
        this.pos.y = h;
        this.vel.y = -(this.nrm.x * this.vel.x + this.nrm.z * this.vel.z) / this.nrm.y;
      } else { this.grounded = false; this.airTime = 0; this.tricked = false; this.events.push({ t: 'air' }); }
    } else if (gap <= 0) {
      const impact = -(this.vel.y - -(this.nrm.x * this.vel.x + this.nrm.z * this.vel.z) / this.nrm.y);
      this.pos.y = h; this.grounded = true;
      if (this.airTime > 0.15) this.events.push({ t: 'land', power: Math.max(0, impact) });
      if (this.airTime > 0.35) { this.miniWindow = 0.55; if (this.tricked && this.trick <= 0.12) this.addBoost('trick'); }
      this.airTime = 0; this.tricked = false; this.trick = 0;
      this.vel.y = 0;
    }
    if (this.grounded && this.padCd <= 0) for (const p of T.pads) {
      let d = L.s - p.s; if (d > T.length / 2) d -= T.length; if (d < -T.length / 2) d += T.length;
      if (Math.abs(d) < 4.5 && Math.abs(L.lat - p.lat) < 2.9) { this.padCd = 0.6; this.addBoost('pad'); }
    }
    this.stat.top = Math.max(this.stat.top, this.speed);
  }

  private ground(dt: number, th: number, st: number, held: boolean, press: boolean, course: number) {
    const sp = this.spec, v = this.speed, av = Math.abs(v);
    // ---- drift state
    if (!this.drifting) {
      if ((held || this.driftBuf > 0) && Math.abs(st) > 0.22 && v > 10) {
        this.drifting = true; this.releasing = false; this.driftDir = Math.sign(st); this.driftTime = 0; this.driftPeak = 0; this.driftBuf = 0;
        this.slipVel = 2.6; this.stat.drifts++; this.events.push({ t: 'drift' });
      }
    } else {
      this.driftTime += dt;
      const against = st * this.driftDir < -0.3;
      if (press && against) {            // flick straight into the opposite drift (S-bends)
        this.events.push({ t: 'driftEnd', time: this.driftTime }); if (this.driftTime > 0.3) this.miniWindow = 0.5;
        this.driftDir = -this.driftDir; this.driftTime = 0; this.driftPeak = 0; this.releasing = false; this.slipVel = 5; this.stat.drifts++; this.events.push({ t: 'drift' });
      } else if (held && this.releasing) { this.releasing = false; }
      else if (!held && !this.releasing && this.driftTime > 0.1) {
        this.releasing = true; if (this.driftTime > 0.28 && this.driftPeak > 0.22) this.miniWindow = 0.7;
      }
      if (v < 7) this.endDrift();
    }
    // ---- mini boost
    if (this.miniBuffer > 0 && this.miniWindow > 0 && this.control && this.stun <= 0) { this.miniBuffer = 0; this.miniWindow = 0; this.addBoost('mini'); if (this.charging) this.addCharge(0.04); }

    const gripMul = this.grip * (this.offroad ? 0.72 : 1);
    let engineCap = 1;
    if (this.drifting) {
      const dir = this.driftDir, into = st * dir;                // -1 counter .. +1 into the corner
      let slip = this.slip * dir;                                  // positive = nose inside the corner
      const bite = clamp01((slip + 0.05) / 0.38);
      if (!this.releasing) {
        const target = (into >= 0 ? lerp(31, 47, into) : lerp(31, 13, -into)) * DEG * (0.9 + 0.1 * sp.drift);
        const k = 92, c = 15.5;                                   // ~0.2 s to swing out, a touch of overshoot
        this.slipVel += (k * (target - slip) - c * this.slipVel) * dt; slip += this.slipVel * dt;
        const lat = lerp(10, 45, Math.pow((into + 1) / 2, 0.85)) * sp.drift * gripMul * (th < -0.1 ? 1.2 : 1);
        course -= dir * Math.min(lat / Math.max(av, 9), 2.2) * bite * dt;
      } else {
        // letting go: the course snaps toward the nose; steering in holds the slide longer, counter-steer or a mini boost kills it fast
        const tau = this.boosts.mini > 0 ? 0.075 : into > 0.3 ? 0.26 : into < -0.3 ? 0.085 : 0.15;
        const d = Math.min(slip, Math.max(slip / tau, 1.1) * dt); this.slipVel = -d / dt * 0.2; slip -= d;
        course -= dir * d * (into < -0.3 ? 0.3 : 0.62);
        course -= dir * Math.max(0, into) * 20 / Math.max(av, 9) * dt;
        if (slip < 0.1) this.endDrift();
      }
      this.driftPeak = Math.max(this.driftPeak, slip);
      this.yaw = course - dir * slip;                              // slip = course - yaw
      this.slip = dir * slip; this.yawVel = dir * 1.2;
      const s = Math.sin(clamp(slip, 0, 1.2));
      engineCap = 1 - 0.25 * s;
      if (this.charging && v > 9) {
        const rate = clamp01(s / 0.62) * clamp01(v / 26) * sp.charge / 2.15; this.driftGain = rate; this.addCharge(rate * dt);
      }
    } else {
      this.driftGain = 0;
      const want = st * this.gripYaw(v) * (v < -0.3 ? -1 : 1);
      this.yawVel = moveTo(this.yawVel, want, (Math.abs(want) > Math.abs(this.yawVel) ? 16 : 22) * dt);
      const d = this.yawVel * dt; this.yaw -= d;
      // small natural slide: the course chases the nose
      let slip = wrapAngle(course - this.yaw); if (av < 0.4) slip = 0;
      slip *= Math.exp(-(av < 6 ? 16 : 10.5) * gripMul * dt);
      course = this.yaw + slip; this.slip = slip;
      engineCap = 1 - 0.05 * Math.abs(st) * clamp01(av / 25);
    }

    // ---- longitudinal
    const boosting = this.boosting, base = sp.top * this.speedMul * (1 + this.draft * 0.07);
    let top = boosting ? this.boostTop() * lerp(1, engineCap, 0.55) : base * engineCap;
    if (this.offroad) top *= boosting ? 0.92 : 0.66;
    let nv = v;
    if (this.stun > 0) nv *= Math.exp(-(this.stunKind === 'trap' ? 4.5 : 1.9) * dt);
    else if (th > 0.05 || boosting) {
      if (nv < top) {
        const x = clamp01(nv / top);
        const a = boosting ? 46 : sp.accel * (nv < 0 ? 40 : lerp(22, 5.5, Math.pow(x, 1.5)));
        nv = Math.min(top, nv + a * Math.max(th, boosting ? 1 : 0) * dt);
      }
    } else if (th < -0.05) nv = nv > 0.5 ? Math.max(0, nv - 36 * -th * dt) : Math.max(-10, nv + 13 * th * dt);
    else nv = moveTo(nv, 0, 3.4 * dt);
    if (nv > top) nv = Math.max(top, nv - (this.offroad ? 20 : this.drifting ? 7.5 : 4.6 + (nv - top) * 0.55) * dt);  // boosts bleed off gradually
    // hills
    const slope = -(this.nrm.x * Math.sin(course) + this.nrm.z * Math.cos(course)); // dy per metre travelled
    nv += clamp(-slope * 12, -2.5, 2.5) * dt * (av > 2 ? 1 : 0);
    if (th === 0 && !boosting && Math.abs(nv) < 0.4) nv = 0;
    this.speed = nv; this.applyCourse(course);
  }
}

/** Kart-to-kart contact: two-circle bodies, mass-weighted, never cancels momentum along the road. */
export function collideKarts(a: Kart, b: Kart) {
  if (Math.abs(a.pos.y - b.pos.y) > 1.5) return;
  const dx0 = b.pos.x - a.pos.x, dz0 = b.pos.z - a.pos.z; if (dx0 * dx0 + dz0 * dz0 > 12) return;
  const R = 1.36;
  let best = 0, nx = 0, nz = 0;
  for (const i of [-0.55, 0.55]) for (const j of [-0.55, 0.55]) {
    const dx = dx0 + Math.sin(b.yaw) * j - Math.sin(a.yaw) * i, dz = dz0 + Math.cos(b.yaw) * j - Math.cos(a.yaw) * i, d = Math.hypot(dx, dz);
    if (d < R && R - d > best) { best = R - d; nx = dx / (d || 1); nz = dz / (d || 1); }
  }
  if (!best) return;
  const ma = a.spec.weight, mb = b.spec.weight, wa = mb / (ma + mb), wb = 1 - wa;
  a.pos.x -= nx * best * wa; a.pos.z -= nz * best * wa; b.pos.x += nx * best * wb; b.pos.z += nz * best * wb;
  const rel = (a.vel.x - b.vel.x) * nx + (a.vel.z - b.vel.z) * nz;
  if (rel > 0) {
    const j = rel * 1.05 + 0.8;
    a.vel.x -= nx * j * wa; a.vel.z -= nz * j * wa; b.vel.x += nx * j * wb; b.vel.z += nz * j * wb;
    if (rel > 1.2) { a.events.push({ t: 'bump', power: rel }); b.events.push({ t: 'bump', power: rel }); }
  }
}
