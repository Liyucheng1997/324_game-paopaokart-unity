import { Track } from '../src/track/track.ts'; import { TRACKS } from '../src/track/tracks.ts'; import { Race } from '../src/sim/race.ts'; import { Kart, KARTS } from '../src/sim/kart.ts';
const DT = 1 / 120;
if (process.argv[2] !== 'h') for (const d of TRACKS) for (const mode of ['speed', 'item'] as const) {
  const T = new Track(d), race = new Race({ track: T, mode, laps: 3, difficulty: 2, kart: 0, driver: 0, color: 0, allAI: true, seed: 5 });
  let t = 0; const hits: any = {}; let nan = false, far = 0;
  while (t < 240 && race.finished < 6) { race.step(DT); t += DT; for (const k of race.karts) { for (const e of k.events) { hits[e.t] = (hits[e.t] || 0) + 1; } k.events.length = 0; if (!isFinite(k.pos.x + k.pos.y + k.speed)) nan = true; far = Math.max(far, Math.abs(k.loc.lat)); } race.events.length = 0; }
  console.log(`\n== ${d.id} ${mode} t=${t.toFixed(1)} nan=${nan} maxlat=${far.toFixed(1)}/${T.wall}`, JSON.stringify(hits));
  for (const r of race.standings()) { const s = r.kart.stat; console.log(r.place, r.kart.name, r.kart.spec.id, 'skill', r.ai!.skill.toFixed(2), 'fin', r.finish.toFixed(1), 'laps', r.laps.map(x => x.toFixed(1)).join(' '), `drift ${s.drifts} mini ${s.minis} cw ${s.cw} n2o ${s.nitros} wall ${s.walls} top ${(s.top * 6.6).toFixed(0)}km/h`); }
}
// ---- handling probe on an infinite flat plane
const flat: any = { wall: 1e9, half: 1e9, n: 10, pads: [], length: 1e9, flatRight: [{ x: -1, y: 0, z: 0 }], locate(_x: number, _z: number, _h: number, o: any) { o.i = 0; o.lat = 0; o.s = 0; return o; }, height(_l: any, n: any) { n?.set(0, 1, 0); return 0; }, yawAt: () => 0, fwd: [{ x: 0, y: 0, z: 1 }] };
const mk = () => { const k = new Kart(flat, KARTS[0]); k.place(0, 0, 0, 0, 0); k.control = true; return k; };
{ const k = mk(); k.input.throttle = 1; let t = 0; const m: number[] = []; for (const v of [15, 25, 29, 30.5]) { while (k.speed < v && t < 20) { k.step(DT); t += DT; } m.push(+t.toFixed(2)); } console.log('\naccel to 15/25/29/30.5 m/s:', m); }
const run = (label: string, script: (t: number, k: Kart) => void, T = 2.4) => { const k = mk(); k.input.throttle = 1; k.speed = 30; k.vel.set(0, 0, 30); const rows: string[] = []; let y0 = 0; for (let t = 0, c = 0; t < T; t += DT, c++) { script(t, k); if (c % 24 === 0) { rows.push(`t${t.toFixed(1)} v${k.speed.toFixed(1)} slip${(k.slip * 57.3).toFixed(0)} course${(-k.course * 57.3).toFixed(0)} nose${(-k.yaw * 57.3).toFixed(0)} chg${(k.tanks + k.charge).toFixed(2)}`); } k.step(DT); } console.log(`\n# ${label}\n` + rows.join('\n')); };
run('grip full right', (t, k) => { k.input.steer = 1; }, 1.6);
run('drift full in 1.2s, release, tap boost', (t, k) => { k.input.steer = t < 1.2 ? 1 : 0; k.input.drift = t < 1.2; if (Math.abs(t - 1.3) < DT / 2) k.pressThrottle(); });
run('drift neutral 1.5s then counter', (t, k) => { k.input.steer = t < 0.15 ? 1 : t < 1.5 ? 0 : -1; k.input.drift = t < 1.5; }, 2);
run('S-bend flick', (t, k) => { k.input.steer = t < 0.9 ? 1 : -1; k.input.drift = t < 0.85 || t > 0.95; }, 2);
