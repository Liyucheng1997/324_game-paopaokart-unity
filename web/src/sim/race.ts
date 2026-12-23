import { Vector3 } from 'three';
import { clamp, lerp, mod, moveTo, Rng } from '../core/math.ts';
import { Track } from '../track/track.ts';
import { Kart, KARTS, collideKarts } from './kart.ts';
import { AI } from './ai.ts';

export type ItemId = 'booster' | 'missile' | 'bomb' | 'banana' | 'shield' | 'magnet';
export const ITEM_IDS: ItemId[] = ['booster', 'missile', 'bomb', 'banana', 'shield', 'magnet'];
export type Mode = 'speed' | 'item';
export type Phase = 'intro' | 'count' | 'race' | 'done';
export interface Racer {
  kart: Kart; ai: AI | null; lap: number; half: boolean; lapStart: number; best: number; laps: number[]; finish: number; place: number; retired: boolean;
  progress: number; wrong: number; respawnAt: number; slots: ItemId[]; roulette: number; driver: number; color: number; draftT: number; idle: number;
}
export interface Box { i: number; lat: number; pos: Vector3; cd: number; }
export interface Missile { id: number; owner: Kart; target: Kart | null; s: number; lat: number; pos: Vector3; yaw: number; ttl: number; }
export interface Bomb { id: number; from: Vector3; to: Vector3; t: number; pos: Vector3; owner: Kart; }
export interface Zone { id: number; pos: Vector3; t: number; owner: Kart; }
export interface Banana { id: number; pos: Vector3; arm: number; owner: Kart; }
export type RaceEvent =
  | { t: 'count'; n: number } | { t: 'go' } | { t: 'lap'; lap: number; time: number; final: boolean; best: boolean } | { t: 'finish'; place: number }
  | { t: 'explode'; pos: Vector3 } | { t: 'splash'; pos: Vector3 } | { t: 'pickup'; k: Kart; pos: Vector3 } | { t: 'use'; k: Kart; item: ItemId }
  | { t: 'respawn'; k: Kart } | { t: 'overtake'; place: number; up: boolean } | { t: 'peel'; pos: Vector3 } | { t: 'results' };

export interface RaceOpts { track: Track; mode: Mode; laps: number; difficulty: number; kart: number; driver: number; color: number; seed?: number; allAI?: boolean; count?: number; }
export const RIVALS = ['小火', '团子', '阿雷', '琪琪', '大壮', '露娜', '豆包', '飞飞'];
let uid = 1;

export class Race {
  track: Track; opts: RaceOpts; racers: Racer[] = []; karts: Kart[] = []; player!: Racer;
  phase: Phase = 'intro'; phaseT = 0; time = 0; countdown = 3; finished = 0; retireIn = -1; events: RaceEvent[] = [];
  boxes: Box[] = []; missiles: Missile[] = []; bombs: Bomb[] = []; zones: Zone[] = []; bananas: Banana[] = [];
  introLen = 4.2; private rng: Rng; private beep = 9; private place = 0; private placeT = 0;

  constructor(o: RaceOpts) {
    this.opts = o; this.track = o.track; this.rng = new Rng(o.seed ?? (Math.random() * 1e9) | 0);
    const T = o.track, count = o.count ?? 6, names = [...RIVALS].sort(() => this.rng.next() - 0.5);
    const colors = [0, 1, 2, 3, 4, 5, 6, 7].filter(c => c !== o.color).sort(() => this.rng.next() - 0.5);
    const base = [0.62, 0.8, 0.96][o.difficulty];
    for (let k = 0; k < count; k++) {
      const me = k === count - 2, spec = me ? KARTS[o.kart] : KARTS[(k + o.kart + 1) % KARTS.length];
      const kart = new Kart(T, spec); kart.id = k; kart.isPlayer = me && !o.allAI; kart.name = me ? '你' : names[k];
      kart.charging = o.mode === 'speed'; kart.grip = T.def.theme === 'snow' ? 0.93 : 1;
      const back = 7 + Math.floor(k / 2) * 6.4 + (k % 2) * 3.2, i = mod(-Math.round(back / T.ds), T.n), lat = k % 2 ? 3 : -3, p = T.point(i, lat);
      kart.place(p.x, p.y, p.z, T.yawAt(i), i); kart.grounded = true;
      const skill = clamp(base + (this.rng.next() - 0.5) * 0.12 + (count - k) * 0.008, 0.45, 1.05);
      const r: Racer = { kart, ai: kart.isPlayer ? null : new AI(kart, skill), lap: 0, half: true, lapStart: 0, best: 0, laps: [], finish: 0, place: 0, retired: false, progress: 0, wrong: 0, respawnAt: -9, slots: [], roulette: 0,
        driver: me ? o.driver : (o.driver + 1 + k) % 4, color: me ? o.color : colors[k % colors.length], draftT: 0, idle: 0 };
      this.racers.push(r); this.karts.push(kart); if (me) this.player = r;
    }
    if (o.mode === 'item') for (const i of T.itemRows) for (let q = -2; q <= 2; q++) this.boxes.push({ i, lat: q * 2.9, pos: T.point(i, q * 2.9, 1.15), cd: 0 });
    this.rank();
  }
  of(k: Kart) { return this.racers[k.id]; }
  slots(k: Kart) { const r = this.of(k); return r.roulette > 0 ? [] : r.slots; }
  gap(a: Kart, b: Kart) { return this.of(b).progress - this.of(a).progress; }
  targetAhead(k: Kart, range: number) { let best: Kart | null = null, bg = range; for (const o of this.racers) { if (o.kart === k || o.finish || o.retired) continue; const g = this.gap(k, o.kart); if (g > 1 && g < bg) { bg = g; best = o.kart; } } return best; }
  lockedOn(k: Kart) { return this.missiles.some(m => m.target === k); }
  hazards(): { x: number; z: number }[] { return [...this.bananas.map(b => b.pos), ...this.zones.map(z => z.pos)]; }
  standings() { return [...this.racers].sort((a, b) => (a.place && b.place ? a.place - b.place : a.place ? -1 : b.place ? 1 : b.progress - a.progress)); }
  rankOf(r: Racer) { return this.standings().indexOf(r) + 1; }

  step(dt: number) {
    this.phaseT += dt;
    if (this.phase === 'intro' && this.phaseT > this.introLen) this.beginCount();
    else if (this.phase === 'count') {
      this.countdown = 3 - this.phaseT; const n = Math.ceil(this.countdown);
      if (n < this.beep && n > 0) { this.beep = n; this.events.push({ t: 'count', n }); }
      if (this.countdown <= 0) { this.phase = 'race'; this.phaseT = 0; this.time = 0; this.events.push({ t: 'go' }); for (const r of this.racers) { r.kart.control = true; r.kart.startBoostCheck(); } }
    } else if (this.phase !== 'intro') this.time += dt;

    for (const r of this.racers) r.ai?.step(dt, this);
    for (const k of this.karts) k.step(dt);
    for (let a = 0; a < this.karts.length; a++) for (let b = a + 1; b < this.karts.length; b++) collideKarts(this.karts[a], this.karts[b]);
    this.draft(dt);
    if (this.phase === 'race' || this.phase === 'done') { this.rank(); if (this.opts.mode === 'item') this.items(dt); this.rubber(); this.retire(dt); this.watchPlace(dt); }
  }
  skipIntro() { if (this.phase === 'intro') this.beginCount(); }
  private beginCount() { this.phase = 'count'; this.phaseT = 0; }

  private rank() {
    const T = this.track, n = T.n;
    for (const r of this.racers) {
      const k = r.kart, i = k.loc.i, p = r.progress;
      if (!r.finish && !r.retired) {
        const prev = r.idle >= 0 ? (r as any).pi ?? i : i; (r as any).pi = i;
        if (i > n * 0.4 && i < n * 0.6) r.half = true;
        if (prev > n * 0.85 && i < n * 0.15 && r.half) {
          r.half = false; const lt = this.time - r.lapStart;
          if (r.lap >= 1) { r.laps.push(lt); const best = !r.best || lt < r.best; if (best) r.best = lt; if (k.isPlayer && r.lap < this.opts.laps) this.events.push({ t: 'lap', lap: r.lap + 1, time: lt, final: r.lap + 1 === this.opts.laps, best: best && r.lap > 1 }); }
          r.lapStart = this.time; r.lap++;
          if (r.lap > this.opts.laps) this.finish(r);
        } else if (prev < n * 0.15 && i > n * 0.85 && r.lap >= 1) { r.lap--; r.half = true; }
        r.progress = (r.lap - 1) * T.length + k.loc.s;
        const f = T.fwd[i], al = k.vel.x * f.x + k.vel.z * f.z; r.wrong = al < -3 ? r.wrong + 1 / 120 : 0;
      } else r.progress = this.opts.laps * T.length + 5000 - r.place * 10;
    }
  }
  private finish(r: Racer) {
    r.finish = this.time; r.place = ++this.finished; if (this.finished === 1) this.retireIn = 20;
    if (r === this.player) { this.events.push({ t: 'finish', place: r.place }); r.ai ??= new AI(r.kart, 0.8); r.kart.isPlayer = false; r.kart.input.drift = false; this.phase = 'done'; this.phaseT = 0; }
  }
  private retire(dt: number) {
    if (this.retireIn <= 0) return; this.retireIn -= dt;
    if (this.retireIn <= 0) for (const r of this.standings()) if (!r.finish && !r.retired) { r.retired = true; r.place = ++this.finished; if (r === this.player) { this.events.push({ t: 'finish', place: r.place }); r.ai ??= new AI(r.kart, 0.7); r.kart.isPlayer = false; this.phase = 'done'; this.phaseT = 0; } }
  }
  /** AI pace: difficulty sets the ceiling, individual skill spreads the field, and a gentle elastic keeps the pack in touch */
  private rubber() {
    const pl = this.player, d = this.opts.difficulty, base = [0.875, 0.94, 0.995][d], s = [1.2, 1, 0.7][d];
    for (const r of this.racers) {
      if (!r.ai || r.finish) { r.kart.speedMul = 1; continue; }
      const pace = base + (r.ai.skill - [0.62, 0.8, 0.96][d]) * 0.22, live = pl.finish || this.opts.allAI ? 1 : 1 - clamp((r.progress - pl.progress) / 260, -0.065, 0.085) * s;
      r.kart.speedMul = moveTo(r.kart.speedMul, r === pl ? 1 : pace * live, 0.0006);
    }
  }
  private draft(dt: number) {
    for (const r of this.racers) {
      const k = r.kart, fx = Math.sin(k.yaw), fz = Math.cos(k.yaw); let on = false;
      if (k.speed > 20) for (const o of this.karts) { if (o === k) continue; const dx = o.pos.x - k.pos.x, dz = o.pos.z - k.pos.z, a = dx * fx + dz * fz, s = Math.abs(-dx * fz + dz * fx); if (a > 2.5 && a < 17 && s < 1.7 && o.speed > 15) on = true; }
      r.draftT = on ? Math.min(2, r.draftT + dt) : Math.max(0, r.draftT - dt * 2.5); k.draft = clamp((r.draftT - 0.4) / 0.7, 0, 1);
    }
  }
  private watchPlace(dt: number) {
    const p = this.rankOf(this.player); if (!this.place) this.place = p;
    if (p !== this.place && this.phase === 'race') { this.placeT += dt; if (this.placeT > 0.5) { if (this.time > 5) this.events.push({ t: 'overtake', place: p, up: p < this.place }); this.place = p; this.placeT = 0; } } else this.placeT = 0;
  }
  respawn(r: Racer) {
    if (this.time - r.respawnAt < 1.5) return; const T = this.track, i = mod(r.kart.loc.i - 2, T.n), p = T.point(i, clamp(r.kart.loc.lat, -3, 3), 0.7);
    r.kart.place(p.x, p.y, p.z, T.yawAt(i), i); r.kart.invuln = 1.5; r.respawnAt = this.time; this.events.push({ t: 'respawn', k: r.kart });
  }

  // ---------------------------------------------------------------- items
  private roll(rank: number): ItemId {
    const t = (rank - 1) / Math.max(1, this.racers.length - 1);
    const w: [ItemId, number, number][] = [['booster', 15, 34], ['missile', 5, 28], ['bomb', 22, 14], ['banana', 32, 5], ['shield', 24, 6], ['magnet', 2, 18]];
    let r = this.rng.next() * w.reduce((s, e) => s + lerp(e[1], e[2], t), 0);
    for (const e of w) { r -= lerp(e[1], e[2], t); if (r <= 0) return e[0]; } return 'booster';
  }
  useItem(k: Kart) {
    const r = this.of(k); if (r.roulette > 0 || !r.slots.length || k.stun > 0 || !k.control) return;
    const it = r.slots.shift()!, T = this.track; this.events.push({ t: 'use', k, item: it });
    const tgt = this.targetAhead(k, 260);
    if (it === 'booster') k.addBoost('item');
    else if (it === 'shield') k.shield = 7;
    else if (it === 'magnet') { k.addBoost('item', 1.25); if (tgt) { k.magnet = 2.4; (k as any).magTarget = tgt; } }
    else if (it === 'missile') this.missiles.push({ id: uid++, owner: k, target: tgt, s: k.loc.s + 3, lat: k.loc.lat, pos: k.pos.clone(), yaw: k.yaw, ttl: 6 });
    else if (it === 'bomb') { const i = k.loc.i + 30 + Math.round(k.speed * 0.35), lat = tgt && this.gap(k, tgt) < 60 ? tgt.loc.lat : clamp(k.loc.lat, -5, 5); this.bombs.push({ id: uid++, owner: k, from: k.pos.clone().add(new Vector3(0, 1.4, 0)), to: T.point(i, lat, 0.2), t: 0, pos: k.pos.clone() }); }
    else { const p = k.pos.clone().add(new Vector3(-Math.sin(k.yaw) * 2.6, 0.05, -Math.cos(k.yaw) * 2.6)); this.bananas.push({ id: uid++, owner: k, pos: p, arm: 0.6 }); }
  }
  private items(dt: number) {
    const T = this.track;
    for (const r of this.racers) if (r.roulette > 0) r.roulette -= dt;
    for (const b of this.boxes) {
      if (b.cd > 0) { b.cd -= dt; continue; }
      for (const r of this.racers) if (r.kart.pos.distanceToSquared(b.pos) < 4.2) { b.cd = 3.2; if (r.slots.length < 2) { r.slots.push(this.roll(this.rankOf(r))); r.roulette = 0.9; } this.events.push({ t: 'pickup', k: r.kart, pos: b.pos }); break; }
    }
    this.missiles = this.missiles.filter(m => {
      m.ttl -= dt; const sp = 62, tg = m.target; m.s = mod(m.s + sp * dt, T.length); const i = mod(Math.floor(m.s / T.ds), T.n);
      if (tg) m.lat = moveTo(m.lat, tg.loc.lat, 14 * dt); else m.lat = moveTo(m.lat, T.line[i], 5 * dt);
      const q = T.point(i, m.lat, 0.9).lerp(T.point(i + 1, m.lat, 0.9), m.s / T.ds - i); m.yaw = Math.atan2(q.x - m.pos.x, q.z - m.pos.z); m.pos.copy(q);
      for (const r of this.racers) if (r.kart !== m.owner && r.kart.pos.distanceToSquared(m.pos) < 5.5) { r.kart.hit('launch'); this.events.push({ t: 'explode', pos: m.pos.clone() }); return false; }
      return m.ttl > 0;
    });
    this.bombs = this.bombs.filter(b => { b.t += dt / 0.75; b.pos.lerpVectors(b.from, b.to, Math.min(1, b.t)); b.pos.y += Math.sin(Math.min(1, b.t) * Math.PI) * 5.5; if (b.t >= 1) { this.zones.push({ id: uid++, pos: b.to.clone(), t: 2.6, owner: b.owner }); this.events.push({ t: 'splash', pos: b.to.clone() }); return false; } return true; });
    this.zones = this.zones.filter(z => { z.t -= dt; for (const r of this.racers) if (!(r.kart === z.owner && z.t > 2) && r.kart.pos.distanceToSquared(z.pos) < 20 && r.kart.stun <= 0) r.kart.hit('trap'); return z.t > 0; });
    this.bananas = this.bananas.filter(b => { b.arm -= dt; for (const r of this.racers) if (!(r.kart === b.owner && b.arm > 0) && r.kart.pos.distanceToSquared(b.pos) < 2.6) { r.kart.hit('spin'); this.events.push({ t: 'peel', pos: b.pos.clone() }); return false; } return true; });
    for (const k of this.karts) if (k.magnet > 0) { const t: Kart | undefined = (k as any).magTarget; if (t && this.gap(k, t) > 3) { t.vel.x *= 1 - 0.12 * dt; t.vel.z *= 1 - 0.12 * dt; k.boosts.item = Math.max(k.boosts.item, 0.1); } }
  }
}
