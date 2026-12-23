import { Track } from '../src/track/track.ts'; import { TRACKS } from '../src/track/tracks.ts'; import fs from 'node:fs';
const out: any = {};
for (const d of TRACKS) {
  const t = new Track(d); let minR = 1e9, clr = 1e9, ci = [0, 0], ms = 0;
  for (let i = 0; i < t.n; i++) { minR = Math.min(minR, 1 / Math.max(1e-6, Math.abs(t.curv[i]))); ms = Math.max(ms, Math.abs(t.slope[i]));
    for (let j = i + 1; j < t.n; j += 2) { const gap = Math.min(j - i, t.n - j + i); if (gap < 90) continue; const q = Math.hypot(t.pos[i].x - t.pos[j].x, t.pos[i].z - t.pos[j].z); if (q < clr) { clr = q; ci = [i / t.n, j / t.n]; } } }
  const ju = t.jumps.map(j => (t.maxCurv(Math.round(j.s0 / t.ds), -10, 70) * 57.3).toFixed(2));
  console.log(d.id, 'len', t.length.toFixed(0), 'minR', minR.toFixed(1), 'clear', clr.toFixed(1), ci.map(x => x.toFixed(2)), 'maxslope', ms.toFixed(3), 'jumpcurv°/m', ju, 'startcurv', (t.maxCurv(0, -45, 80) * 57.3).toFixed(2));
  out[d.id] = { p: t.pos.map(p => [p.x, p.z]), l: t.pos.map((p, i) => [p.x + t.flatRight[i].x * t.line[i], p.z + t.flatRight[i].z * t.line[i]]), hw: t.half, wall: t.wall, tun: [...t.tunnel], br: [...t.bridge], pads: t.pads, jumps: t.jumps.map(j => Math.round(j.s0 / t.ds)) };
}
fs.writeFileSync(process.argv[2], JSON.stringify(out));
