import { clamp, damp, lerp, mod, moveTo, wrapAngle } from '../core/math.ts';
import type { Kart } from './kart.ts';
import type { Race } from './race.ts';

/** Drives the same physics as the player: racing line, braking, real drifts, mini boosts, nitro, items. */
export class AI {
  k: Kart; skill: number; lane = 0; laneTo = 0; laneT = 0; private miniAt = -1; private relT = 0; private stuck = 0; private rev = 0; private seed = Math.random() * 99;
  private itemT = 0; private itemDelay = 1; private startAt: number; private steer = 0; private drift = false; private nitroT = 0;
  constructor(k: Kart, skill: number) { this.k = k; this.skill = skill; this.startAt = Math.random() < skill * 0.7 ? 0.05 + Math.random() * 0.25 : 0.4 + Math.random() * 0.5; }

  step(dt: number, race: Race) {
    const k = this.k, T = k.track, L = k.loc, inp = k.input, n = T.n;
    if (!k.control) {
      const c = race.countdown; inp.steer = 0; inp.drift = false;
      if (race.phase === 'count' && c <= this.startAt) { if (inp.throttle < 0.5) k.pressThrottle(); inp.throttle = 1; } else inp.throttle = 0;
      return;
    }
    const v = Math.max(k.speed, 0), t = k.time;
    // ---- lanes and overtaking
    this.laneT -= dt; if (this.laneT <= 0) { this.laneT = 2 + Math.random() * 3; this.laneTo = (Math.random() * 2 - 1) * (2.4 - this.skill * 1.4); }
    const fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
    for (const o of race.karts) {
      if (o === k) continue; const dx = o.pos.x - k.pos.x, dz = o.pos.z - k.pos.z, a = dx * fx + dz * fz, s = -dx * fz + dz * fx;
      if (a > 0.5 && a < 13 && Math.abs(s) < 2 && o.speed < v + 1) { this.laneTo = clamp(L.lat - T.line[L.i] + (s > 0 ? -3 : 3), -5, 5); this.laneT = 1.2; }
    }
    for (const h of race.hazards()) { const dx = h.x - k.pos.x, dz = h.z - k.pos.z, a = dx * fx + dz * fz, s = -dx * fz + dz * fx; if (a > 1 && a < 18 && Math.abs(s) < 1.9 && this.skill > 0.6) { this.laneTo = L.lat - T.line[L.i] + (s > 0 ? -3.4 : 3.4); this.laneT = 0.7; } }
    this.lane = moveTo(this.lane, this.laneTo, 2.6 * dt);

    // ---- steering
    const look = clamp(5 + v * 0.42, 7, 21), ti = mod(L.i + Math.round(look), n);
    const lat = clamp(T.line[ti] + this.lane, -T.half + 1.4, T.half - 1.4), r = T.flatRight[ti], p = T.pos[ti];
    const want = Math.atan2(p.x + r.x * lat - k.pos.x, p.z + r.z * lat - k.pos.z);
    const turn = T.turn(L.i, 4, 26, T.lineCurv), near = T.turn(L.i, 0, 12, T.lineCurv), curv = T.maxCurv(L.i, 0, 12 + v * 0.8, T.lineCurv);
    const vMax = Math.sqrt(29 * k.spec.turn * k.grip / Math.max(curv, 1e-3)) * lerp(0.86, 0.97, this.skill);
    const wob = (Math.sin(t * 1.7 + this.seed) + Math.sin(t * 2.9 + this.seed * 2)) * (1.05 - this.skill) * 0.05;
    let throttle = 1;

    const errCourse = -wrapAngle(want - k.course) + wob;        // + = need to go right
    const errNose = -wrapAngle(want - k.yaw) + wob;
    if (!k.drifting) {
      this.drift = false; this.relT = 0;
      this.steer = clamp(errNose * 3.4, -1, 1);
      const need = Math.abs(turn);
      if (need > 0.52 && v > 15 && (v > vMax - 1 || (k.charging && k.tanks < 2 && need > 0.62)) && Math.abs(near) > 0.11 && k.grounded) { this.drift = true; this.steer = Math.sign(turn); }
      else if (v > vMax + 2.5) throttle = v > vMax + 7 ? -1 : 0;
    } else {
      const d = k.driftDir, rem = T.turn(L.i, 0, 15, T.lineCurv) * d;
      this.steer = clamp(errCourse * 4.2 * 1, -1, 1);
      if (!k.releasing && k.driftTime > 0.32 && (rem < 0.16 || errNose * d < -0.34)) this.relT += dt; else if (!k.releasing) this.relT = 0;
      this.drift = this.relT < 0.03;
      if (k.releasing) { this.drift = false; this.steer = clamp(errCourse * 3, -1, 1); if (this.miniAt < 0 && k.miniWindow > 0 && Math.random() < 0.9) this.miniAt = t + lerp(0.4, 0.06, this.skill) * (0.6 + Math.random() * 0.8); }
    }
    if (this.miniAt > 0 && t > this.miniAt) { if (Math.random() < 0.35 + this.skill * 0.65) k.pressThrottle(); this.miniAt = -1; }

    // ---- nitro
    this.nitroT -= dt;
    if (k.charging && k.tanks > 0 && this.nitroT <= 0 && !k.bigBoost && k.grounded) {
      this.nitroT = 0.12; const c = T.maxCurv(L.i, 0, 60, T.lineCurv);
      if ((c < 0.022 || (k.tanks >= 2 && c < 0.034)) && Math.random() < 0.25 + this.skill * 0.5) k.fireNitro();
    }
    if (!k.charging) this.items(dt, race);

    // ---- recovery
    if (Math.abs(k.speed) < 1.6 && k.stun <= 0) this.stuck += dt; else this.stuck = Math.max(0, this.stuck - dt * 2);
    if (this.stuck > 1) { this.rev = 0.8; this.stuck = 0.2; }
    if (this.rev > 0) { this.rev -= dt; throttle = -1; this.steer = -Math.sign(errNose); this.drift = false; }
    inp.throttle = throttle; inp.steer = lerp(inp.steer, this.steer, damp(k.drifting ? 22 : 16, dt)); if (this.drift && !k.drifting) inp.steer = this.steer; inp.drift = this.drift;
  }

  private items(dt: number, race: Race) {
    const k = this.k, it = race.slots(k)[0]; if (!it) { this.itemT = 0; return; }
    this.itemT += dt; if (this.itemT < this.itemDelay) return;
    const ahead = race.targetAhead(k, 160), straight = k.track.maxCurv(k.loc.i, 0, 45) < 0.025; let use = false;
    switch (it) {
      case 'booster': use = straight; break;
      case 'magnet': case 'missile': use = !!ahead || this.itemT > 10; break;
      case 'shield': use = race.lockedOn(k) || this.itemT > 9; break;
      case 'bomb': use = (!!ahead && race.gap(k, ahead) < 34) || this.itemT > 9; break;
      case 'banana': use = race.karts.some(o => o !== k && race.gap(o, k) > 1 && race.gap(o, k) < 18) || this.itemT > 7; break;
    }
    if (use) { race.useItem(k); this.itemT = 0; this.itemDelay = 0.8 + Math.random() * 2.2 * (1.4 - this.skill); }
  }
}
