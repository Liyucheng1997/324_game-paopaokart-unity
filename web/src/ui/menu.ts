import { TRACKS } from '../track/tracks.ts';
import { KARTS } from '../sim/kart.ts';
import { COLORS, DRIVERS } from '../render/kartview.ts';
import type { Mode } from '../sim/race.ts';
import { css, fmt } from './hud.ts';
export interface Save { track: number; mode: Mode; diff: number; laps: number; kart: number; driver: number; color: number; quality: number; best: Record<string, number>; }
export function loadSave(): Save { const d: Save = { track: 0, mode: 'speed', diff: 1, laps: 3, kart: 0, driver: 0, color: 0, quality: matchMedia('(pointer:coarse)').matches ? 0 : 1, best: {} }; try { return { ...d, ...JSON.parse(localStorage.getItem('ppk_save') || '{}') }; } catch { return d; } }
export const store = (s: Save) => localStorage.setItem('ppk_save', JSON.stringify(s));
export const bestKey = (s: { track: number; mode: string; laps: number }) => `${TRACKS[s.track].id}_${s.mode}_${s.laps}`;
export class Menu {
  root = document.createElement('div'); s: Save; cb: { change: (k: keyof Save) => void; start: () => void; sound: (n: string) => void }; heads: string[] = []; private maps: number[][][] = [];
  constructor(ui: HTMLElement, s: Save, cb: Menu['cb']) { this.s = s; this.cb = cb; this.root.id = 'menu'; this.root.className = 'fade hide'; ui.append(this.root); this.root.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]'); if (!b) return; const [k, v] = b.dataset.a!.split(':'); this.act(k, +v, v); }); this.root.addEventListener('pointerover', e => { if ((e.target as HTMLElement).closest('button')) cb.sound('hover'); }); }
  setMaps(m: number[][][]) { this.maps = m; }
  act(k: string, n: number, raw = '') { const s = this.s as any; if (k === 'go') { this.cb.start(); return; } if (k === 'kart±') { s.kart = (s.kart + n + KARTS.length) % KARTS.length; k = 'kart'; } else if (k === 'mode') s.mode = raw; else s[k] = n; this.cb.sound('click'); store(this.s); this.draw(); this.cb.change(k as keyof Save); }
  show(on: boolean) { this.root.classList.toggle('hide', !on); }
  draw() {
    const s = this.s, on = (c: boolean) => (c ? 'class="on"' : ''), k = KARTS[s.kart], seg = (key: string, items: [string, string | number][], cur: string | number) => `<div class="seg">${items.map(([n, v]) => `<button data-a="${key}:${v}" ${on(cur === v)}>${n}</button>`).join('')}</div>`;
    this.root.innerHTML = `<div class="top"><h1><i>泡泡</i>卡丁车</h1><p>漂移 · 氮气 · 道具大乱斗</p></div>
    <div class="col l"><div class="sec pane"><h3>模式</h3>${seg('mode', [['竞速赛', 'speed'], ['道具赛', 'item']], s.mode)}</div>
      <div class="sec pane"><h3>赛道</h3><div class="trk">${TRACKS.map((t, i) => `<button data-a="track:${i}" ${on(s.track === i)}><canvas width="174" height="138" data-m="${i}"></canvas><div><b>${t.name}</b><span>${t.sub}</span></div><em class="num"><i>${'★'.repeat(t.stars)}</i><br>${s.best[bestKey({ ...s, track: i })] ? fmt(s.best[bestKey({ ...s, track: i })]) : '暂无纪录'}</em></button>`).join('')}</div></div>
      <div class="sec pane"><h3>对手水平</h3>${seg('diff', [['轻松', 0], ['标准', 1], ['高手', 2]], s.diff)}<h3 style="margin-top:1.1rem">圈数</h3>${seg('laps', [['1', 1], ['2', 2], ['3', 3], ['5', 5]], s.laps)}</div></div>
    <div class="col r"><div class="sec pane"><div class="kt"><button data-a="kart±:-1" aria-label="上一辆">◀</button><div><b>${k.name}</b><span>${k.blurb}</span></div><button data-a="kart±:1" aria-label="下一辆">▶</button></div><div class="st">${['极速', '加速', '操控', '漂移'].map((n, i) => `<span>${n}</span><i><b style="width:${k.bars[i] * 20}%"></b></i>`).join('')}</div></div>
      <div class="sec pane"><h3>涂装 <span>${COLORS[s.color].name}</span></h3><div class="sw">${COLORS.map((c, i) => `<button data-a="color:${i}" ${on(s.color === i)} aria-label="${c.name}" style="background:linear-gradient(135deg,${css(c.a)} 58%,${css(c.b)} 59%)"></button>`).join('')}</div></div>
      <div class="sec pane"><h3>车手 <span>${DRIVERS[s.driver].name} · ${DRIVERS[s.driver].blurb}</span></h3><div class="dv">${DRIVERS.map((d, i) => `<button data-a="driver:${i}" ${on(s.driver === i)} aria-label="${d.name}">${this.heads[i] ? `<img src="${this.heads[i]}" alt="">` : d.name}</button>`).join('')}</div></div>
      <div class="sec pane"><h3>画质</h3>${seg('quality', [['流畅', 0], ['高清', 1]], s.quality)}</div><button class="go" data-a="go:0">开始比赛</button></div>
    <div class="keys"><kbd>↑↓←→</kbd> / <kbd>WASD</kbd> 驾驶　<kbd>Shift</kbd> 漂移　<kbd>空格</kbd> 氮气 / 道具　<kbd>Enter</kbd> 开始</div>`;
    this.root.querySelectorAll<HTMLCanvasElement>('canvas[data-m]').forEach(c => { const p = this.maps[+c.dataset.m!]; if (!p) return; const x = c.getContext('2d')!; let a = 1e9, b = -1e9, d = 1e9, e = -1e9; for (const [u, v] of p) { a = Math.min(a, u); b = Math.max(b, u); d = Math.min(d, v); e = Math.max(e, v); } const q = Math.min(150 / (b - a), 114 / (e - d)); x.beginPath(); p.forEach(([u, v], i) => { const X = 87 - (u - (a + b) / 2) * q, Y = 69 - (v - (d + e) / 2) * q; i ? x.lineTo(X, Y) : x.moveTo(X, Y); }); x.closePath(); x.lineJoin = 'round'; x.lineWidth = 13; x.strokeStyle = 'rgba(0,0,0,.4)'; x.stroke(); x.lineWidth = 7; x.strokeStyle = s.track === +c.dataset.m! ? '#ffc21a' : '#fff'; x.stroke(); });
  }
}
