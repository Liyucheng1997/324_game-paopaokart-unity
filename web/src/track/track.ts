import { Vector3 } from 'three';
import { clamp, lerp, mod, smooth, wrapAngle, DEG } from '../core/math.ts';
import type { TrackDef } from './tracks.ts';

/** Sideways layout (m): asphalt | curb | verge | wall */
export const CURB = 1.0, VERGE = 2.6;

export interface Loc { i: number; u: number; s: number; lat: number; }

/** Arc-length sampled closed circuit: banked frames, curvature, racing line, analytic surface queries. */
export class Track {
  def: TrackDef; n: number; ds: number; length: number; half: number; wall: number;
  pos: Vector3[] = []; fwd: Vector3[] = []; right: Vector3[] = []; up: Vector3[] = []; flatRight: Vector3[] = [];
  curv: Float32Array;       // rad per metre, + = right-hand turn
  slope: Float32Array;      // dy/ds
  line: Float32Array;       // racing line lateral
  lineCurv: Float32Array;   // curvature along the racing line
  tunnel: Uint8Array; bridge: Uint8Array;
  jumps: { s0: number; len: number; h: number }[];
  pads: { s: number; lat: number; i: number }[];
  itemRows: number[];
  lake?: { x: number; z: number; y: number; r: number };

  constructor(def: TrackDef) {
    this.def = def;
    this.half = def.width / 2; this.wall = this.half + CURB + VERGE;
    const S = def.scale;
    const cp = def.points.map(p => new Vector3(p[0] * S, p[1] * S, p[2] * S));
    const dense: Vector3[] = [];
    for (let k = 0; k < cp.length; k++) {
      const [a, b, c, d] = [-1, 0, 1, 2].map(o => cp[mod(k + o, cp.length)]);
      for (let j = 0; j < 40; j++) dense.push(cr(a, b, c, d, j / 40));
    }
    let P = resample(dense, 1);
    // gaussian smoothing removes the curvature steps at control points
    for (let pass = 0; pass < 3; pass++) P = blur(P, 7);
    P = resample(P, 1);
    this.pos = P; const n = this.n = P.length;
    let L = 0; for (let i = 0; i < n; i++) L += P[i].distanceTo(P[(i + 1) % n]);
    this.length = L; this.ds = L / n;

    const heading = new Float64Array(n);
    this.slope = new Float32Array(n); this.curv = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const f = P[(i + 1) % n].clone().sub(P[mod(i - 1, n)]);
      heading[i] = Math.atan2(f.x, f.z); this.slope[i] = f.y / Math.hypot(f.x, f.z);
      this.fwd.push(f.normalize());
      this.flatRight.push(new Vector3(-Math.cos(heading[i]), 0, Math.sin(heading[i])));
    }
    for (let i = 0; i < n; i++) this.curv[i] = -wrapAngle(heading[(i + 3) % n] - heading[mod(i - 3, n)]) / (6 * this.ds);
    for (let i = 0; i < n; i++) {
      let s = 0; for (let k = -14; k <= 14; k++) s += this.curv[mod(i + k, n)];
      const b = clamp(-(s / 29) * 3.4, -def.maxBank * DEG, def.maxBank * DEG);
      const r = this.flatRight[i].clone().multiplyScalar(Math.cos(b)); r.y = Math.sin(b);
      this.right.push(r);
      this.up.push(r.clone().cross(this.fwd[i]).normalize());
    }
    this.tunnel = new Uint8Array(n); this.bridge = new Uint8Array(n);
    for (const [a, b] of def.tunnels) for (let i = this.at(a); i !== this.at(b); i = (i + 1) % n) this.tunnel[i] = 1;
    if (def.lake) {
      this.lake = { x: def.lake.x * S, z: def.lake.z * S, y: def.lake.y * S, r: def.lake.r * S };
      for (let i = 0; i < n; i++) if (Math.hypot(P[i].x - this.lake.x, P[i].z - this.lake.z) < this.lake.r + 7) this.bridge[i] = 1;
    }
    this.jumps = def.jumps.map(j => ({ s0: this.at(j.t) * this.ds, len: j.len, h: j.h }));
    this.pads = def.pads.map(([t, lat]) => ({ s: this.at(t) * this.ds, lat, i: this.at(t) }));
    this.itemRows = def.itemRows.map(t => this.at(t));
    this.line = new Float32Array(n); this.lineCurv = new Float32Array(n);
    this.solveLine();
  }

  at(t: number) { return mod(Math.round(t * this.n), this.n); }

  /** elastic-band minimum curvature line inside the asphalt */
  private solveLine() {
    const n = this.n, max = this.half - 1.7, o = this.line;
    const px = new Float64Array(n), pz = new Float64Array(n);
    const upd = (i: number) => { px[i] = this.pos[i].x + this.flatRight[i].x * o[i]; pz[i] = this.pos[i].z + this.flatRight[i].z * o[i]; };
    for (let i = 0; i < n; i++) upd(i);
    for (const step of [24, 16, 10, 6, 4]) for (let it = 0; it < 260; it++) for (let q = 0; q < n; q++) {
      const i = (q * 7) % n === 0 ? q : q, a = mod(i - step, n), b = (i + step) % n;
      const dx = (px[a] + px[b]) / 2 - px[i], dz = (pz[a] + pz[b]) / 2 - pz[i];
      o[i] = clamp(o[i] + (dx * this.flatRight[i].x + dz * this.flatRight[i].z) * 0.35, -max, max); upd(i);
    }
    const sm = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0; for (let k = -5; k <= 5; k++) s += o[mod(i + k, n)]; sm[i] = s / 11; }
    this.line.set(sm); for (let i = 0; i < n; i++) upd(i);
    const h = (i: number) => { const a = mod(i - 4, n), b = (i + 4) % n; return Math.atan2(px[b] - px[a], pz[b] - pz[a]); };
    for (let i = 0; i < n; i++) {
      const a = mod(i - 5, n), b = (i + 5) % n;
      this.lineCurv[i] = -wrapAngle(h(b) - h(a)) / Math.max(1, Math.hypot(px[b] - px[i], pz[b] - pz[i]) + Math.hypot(px[i] - px[a], pz[i] - pz[a]));
    }
  }

  nearest(x: number, z: number, hint: number, win = 14) {
    let best = 0, bd = 1e18; const n = this.n;
    const [a, b] = hint < 0 ? [0, n - 1] : [hint - win, hint + win];
    for (let k = a; k <= b; k++) { const i = mod(k, n), p = this.pos[i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = i; } }
    return best;
  }

  locate(x: number, z: number, hint: number, out: Loc): Loc {
    let i = this.nearest(x, z, hint);
    const n = this.n;
    let p = this.pos[i], q = this.pos[(i + 1) % n];
    let dx = q.x - p.x, dz = q.z - p.z, u = ((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz);
    if (u < 0) { i = mod(i - 1, n); p = this.pos[i]; q = this.pos[(i + 1) % n]; dx = q.x - p.x; dz = q.z - p.z; u = ((x - p.x) * dx + (z - p.z) * dz) / (dx * dx + dz * dz); }
    u = clamp(u, 0, 1);
    const fr = this.flatRight[i], fr2 = this.flatRight[(i + 1) % n];
    const cx = p.x + dx * u, cz = p.z + dz * u;
    out.i = i; out.u = u; out.s = (i + u) * this.ds;
    out.lat = (x - cx) * lerp(fr.x, fr2.x, u) + (z - cz) * lerp(fr.z, fr2.z, u);
    return out;
  }

  ramp(s: number) {
    for (const j of this.jumps) { const d = mod(s - j.s0, this.length); if (d <= j.len) return j.h * Math.pow(d / j.len, 1.6); }
    return 0;
  }
  rampSlope(s: number) {
    for (const j of this.jumps) { const d = mod(s - j.s0, this.length); if (d <= j.len) return j.h * 1.6 / j.len * Math.pow(d / j.len, 0.6); }
    return 0;
  }

  /** Drivable surface height and (optionally) normal at a located point. */
  height(l: Loc, nrm?: Vector3) {
    const a = l.i, b = (a + 1) % this.n, u = l.u;
    const ra = this.right[a], rb = this.right[b];
    const bank = lerp(ra.y / Math.hypot(ra.x, ra.z), rb.y / Math.hypot(rb.x, rb.z), u);
    if (nrm) {
      const sl = lerp(this.slope[a], this.slope[b], u) + this.rampSlope(l.s);
      const r = this.flatRight[a], fx = r.z, fz = -r.x;             // flat forward
      nrm.set(-sl * fx - bank * r.x, 1, -sl * fz - bank * r.z).normalize();
    }
    return lerp(this.pos[a].y, this.pos[b].y, u) + bank * l.lat + this.ramp(l.s);
  }

  /** point on the banked road frame; fractional indices interpolate */
  point(i: number, lat: number, h = 0, out = new Vector3()): Vector3 {
    const f = i - Math.floor(i); if (f > 1e-6) return this.point(Math.floor(i), lat, h, out).lerp(this.point(Math.floor(i) + 1, lat, h), f);
    i = mod(i, this.n); const r = this.right[i], u = this.up[i], p = this.pos[i];
    return out.set(p.x + r.x * lat + u.x * h, p.y + r.y * lat + u.y * h, p.z + r.z * lat + u.z * h);
  }
  yawAt(i: number) { const f = this.fwd[mod(i, this.n)]; return Math.atan2(f.x, f.z); }

  maxCurv(i: number, from: number, len: number, arr = this.curv) { let m = 0; for (let k = from; k < from + len; k += 1) m = Math.max(m, Math.abs(arr[mod(i + Math.round(k), this.n)])); return m; }
  turn(i: number, from: number, len: number, arr = this.curv) { let m = 0; for (let k = 0; k < len; k++) m += arr[mod(i + from + k, this.n)] * this.ds; return m; }
}

function cr(p0: Vector3, p1: Vector3, p2: Vector3, p3: Vector3, t: number) {
  const k = (a: Vector3, b: Vector3) => Math.sqrt(a.distanceTo(b));
  const t1 = k(p0, p1), t2 = t1 + k(p1, p2), t3 = t2 + k(p2, p3), q = lerp(t1, t2, t);
  const mix = (a: Vector3, b: Vector3, ta: number, tb: number) => a.clone().multiplyScalar((tb - q) / (tb - ta)).addScaledVector(b, (q - ta) / (tb - ta));
  const a1 = mix(p0, p1, 0, t1), a2 = mix(p1, p2, t1, t2), a3 = mix(p2, p3, t2, t3);
  return mix(mix(a1, a2, 0, t2), mix(a2, a3, t1, t3), t1, t2);
}
function resample(d: Vector3[], step: number) {
  const n = d.length, cum = [0];
  for (let i = 0; i < n; i++) cum.push(cum[i] + d[i].distanceTo(d[(i + 1) % n]));
  const total = cum[n], cnt = Math.round(total / step), out: Vector3[] = []; let j = 0;
  for (let i = 0; i < cnt; i++) { const s = i * total / cnt; while (j < n - 1 && cum[j + 1] < s) j++; out.push(d[j].clone().lerp(d[(j + 1) % n], (s - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]))); }
  return out;
}
function blur(p: Vector3[], r: number) {
  const n = p.length;
  return p.map((_, i) => { const v = new Vector3(); let w = 0; for (let k = -r; k <= r; k++) { const g = Math.exp(-k * k / (r * r * 0.4)); v.addScaledVector(p[mod(i + k, n)], g); w += g; } return v.multiplyScalar(1 / w); });
}
