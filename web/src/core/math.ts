export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const clamp01 = (x: number) => clamp(x, 0, 1);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const invLerp = (a: number, b: number, x: number) => clamp01((x - a) / (b - a));
export const smooth = (a: number, b: number, x: number) => { const t = invLerp(a, b, x); return t * t * (3 - 2 * t); };
export const moveTo = (a: number, b: number, d: number) => (Math.abs(b - a) <= d ? b : a + Math.sign(b - a) * d);
/** frame-rate independent smoothing factor */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const wrapAngle = (a: number) => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };
export const mod = (i: number, n: number) => ((i % n) + n) % n;

export class Rng {
  s: number;
  constructor(seed: number) { this.s = (seed * 2654435761) >>> 0 || 1; }
  next() { let t = (this.s += 0x6d2b79f5); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(a: number, b: number) { return Math.floor(this.range(a, b)); }
  chance(p: number) { return this.next() < p; }
  pick<T>(arr: readonly T[]): T { return arr[Math.floor(this.next() * arr.length)]; }
}

const hash = (x: number, y: number, z: number) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; h ^= h >>> 16;
  return (h & 0xffffff) / 0x1000000;
};
export function noise2(x: number, y: number, seed = 0) {
  const x0 = Math.floor(x), y0 = Math.floor(y); let fx = x - x0, fy = y - y0;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash(x0, y0, seed), hash(x0 + 1, y0, seed), fx), lerp(hash(x0, y0 + 1, seed), hash(x0 + 1, y0 + 1, seed), fx), fy);
}
export function fbm2(x: number, y: number, oct: number, seed = 0) {
  let v = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { v += noise2(x, y, seed + i * 17) * a; n += a; x *= 2.03; y *= 2.03; a *= 0.5; }
  return v / n;
}

/** damped spring, returns nothing; mutates x/v */
export class Spring {
  x = 0; v = 0; k: number; c: number;
  constructor(freq: number, ratio: number) { const w = freq * TAU; this.k = w * w; this.c = 2 * ratio * w; }
  step(target: number, dt: number) {
    const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += (this.k * (target - this.x) - this.c * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
}
