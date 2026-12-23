import { clamp, clamp01, damp, lerp } from './math.ts';
import type { Kart } from '../sim/kart.ts';
const ONE = ['nitro', 'mini', 'pad', 'tank', 'pickup', 'lap', 'final', 'finish', 'count', 'go', 'wall', 'bump', 'land', 'hop', 'explode', 'missile', 'splash', 'spin', 'shield', 'click', 'hover', 'overtake', 'cw', 'throw', 'drop', 'alarm'], LOOP = ['engine_lo', 'engine_mid', 'engine_hi', 'skid', 'boost_loop', 'wind', 'crowd'];
const BARS: Record<string, number> = { menu: 108, forest: 158, snow: 150, city: 142 };
type L = { s: AudioBufferSourceNode; g: GainNode };
export class Audio {
  ctx: AudioContext; master: GainNode; sfx: GainNode; mus: GainNode; b = new Map<string, AudioBuffer>(); private loops: Record<string, L> = {}; private song?: { n: string; s: AudioBufferSourceNode; g: GainNode }; want = ''; vol = { m: 0.55, s: 0.8 }; private rpm = 0; private gear = 0; private lp: BiquadFilterNode; duck = 1;
  constructor() { const c = this.ctx = new AudioContext(); this.master = c.createGain(); const k = c.createDynamicsCompressor(); k.threshold.value = -12; k.ratio.value = 5; this.master.connect(k).connect(c.destination); this.sfx = c.createGain(); this.mus = c.createGain(); this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 20000; this.sfx.connect(this.master); this.mus.connect(this.lp).connect(this.master); try { const v = JSON.parse(localStorage.getItem('ppk_vol') || ''); this.vol = v; } catch { /* first run */ } this.apply(); }
  apply() { this.sfx.gain.value = this.vol.s; this.mus.gain.value = this.vol.m * 0.62; localStorage.setItem('ppk_vol', JSON.stringify(this.vol)); }
  resume() { if (this.ctx.state !== 'running') this.ctx.resume(); }
  private async get(n: string) { if (this.b.has(n)) return this.b.get(n)!; const r = await fetch(`./audio/${n}.mp3`), a = await this.ctx.decodeAudioData(await r.arrayBuffer()); this.b.set(n, a); return a; }
  async load() { await Promise.all([...ONE, ...LOOP].map(n => this.get(n))); }
  play(n: string, v = 1, rate = 1, pan = 0) { const a = this.b.get(n); if (!a || this.ctx.state !== 'running') return; const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), p = this.ctx.createStereoPanner(); s.buffer = a; s.playbackRate.value = rate; g.gain.value = v; p.pan.value = clamp(pan, -1, 1); s.connect(g).connect(p).connect(this.sfx); s.start(); }
  async music(n: string) { if (this.want === n) return; this.want = n; const a = await this.get('music_' + n); if (this.want !== n) return; const t = this.ctx.currentTime; if (this.song) { this.song.g.gain.setTargetAtTime(0, t, 0.25); this.song.s.stop(t + 1.5); } const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = a; s.loop = true; s.loopStart = 0.2; s.loopEnd = 0.2 + 32 * 4 * 60 / BARS[n]; g.gain.value = 0; g.gain.setTargetAtTime(1, t, 0.3); s.connect(g).connect(this.mus); s.start(0, 0.2); this.song = { n, s, g }; }
  muffle(on: boolean) { this.lp.frequency.setTargetAtTime(on ? 700 : 20000, this.ctx.currentTime, 0.15); }
  private loop(n: string) { if (!this.loops[n]) { const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), a = this.b.get(n)!; s.buffer = a; s.loop = true; s.loopStart = 0.1; s.loopEnd = a.duration - 0.13; if (n.startsWith('engine')) s.loopEnd = 1.1; g.gain.value = 0; s.connect(g).connect(this.sfx); s.start(0, 0.1); this.loops[n] = { s, g }; } return this.loops[n]; }
  private set(n: string, v: number, r = 1) { if (!this.b.has(n)) return; const l = this.loop(n), t = this.ctx.currentTime; l.g.gain.setTargetAtTime(v, t, 0.04); l.s.playbackRate.setTargetAtTime(r, t, 0.03); }
  silence() { for (const n of LOOP) if (this.loops[n]) this.set(n, 0); }
  /** layered engine with virtual gears; load, boost and air change the tone */
  engine(k: Kart, dt: number, crowd: number) {
    const v = Math.abs(k.speed) / k.spec.top, x = Math.min(v, 1.15) * 4, g = Math.min(4, Math.floor(x)), f = x - g; if (g !== this.gear) { if (g > this.gear) this.rpm -= 0.22; this.gear = g; }
    const free = !k.grounded || k.stun > 0; let t = 0.22 + (g === 0 ? f * 0.62 : 0.42 + f * 0.40) + (k.bigBoost ? 0.26 : k.boosting ? 0.12 : 0) + (free ? 0.2 : 0) + (k.drifting ? 0.10 : 0); if (!k.control && k.input.throttle > 0) t = 0.75 + Math.random() * 0.05; else if (k.input.throttle <= 0) t *= 0.72;
    this.rpm = lerp(this.rpm, clamp(t, 0.15, 1.4), damp(11, dt)); const r = this.rpm, ld = k.input.throttle > 0 ? 1 : 0.55, a = clamp01(1 - (r - 0.3) / 0.35), c = clamp01((r - 0.66) / 0.35), b = clamp01(1 - a - c + 0.1);
    this.set('engine_lo', a * 0.34 * ld, 0.62 + r * 1.35); this.set('engine_mid', b * 0.24 * ld, 0.42 + r * 0.86); this.set('engine_hi', c * 0.17 * ld, 0.40 + r * 0.60);
    const sl = k.grounded && Math.abs(k.speed) > 7 ? clamp01((Math.abs(k.slip) - 0.14) / 0.5) : 0; this.set('skid', sl * 0.20, 0.86 + sl * 0.22 + v * 0.06); this.set('boost_loop', k.bigBoost ? 0.34 : k.boosting ? 0.15 : 0, 1 + v * 0.1); this.set('wind', clamp01(v - 0.45) * 0.28 + (free ? 0.1 : 0), 0.7 + v * 0.5); this.set('crowd', crowd * 0.32, 1);
  }
}
