import { moveTo } from './math.ts';
export class Input {
  k = new Set<string>(); hit = new Set<string>(); steer = 0; throttle = 0; drift = false; back = false; touch = { l: false, r: false, d: false, n: false, b: false, on: false }; private pad: boolean[] = []; onAny?: () => void;
  constructor() {
    addEventListener('keydown', e => { this.onAny?.(); if (!e.repeat && !this.k.has(e.code)) this.hit.add(e.code); this.k.add(e.code); if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) || (e.ctrlKey && !['KeyR', 'KeyC'].includes(e.code)) || e.code.startsWith('Alt')) e.preventDefault(); });
    addEventListener('keyup', e => this.k.delete(e.code)); addEventListener('blur', () => { this.k.clear(); }); addEventListener('pointerdown', () => this.onAny?.()); addEventListener('contextmenu', e => e.preventDefault());
  }
  any(...c: string[]) { return c.some(x => this.k.has(x)); } pressed(...c: string[]) { return c.some(x => this.hit.has(x)); }
  gasPress = false; nitroPress = false; respawn = false; view = false; pause = false; ok = false;
  poll(dt: number) {
    const t = this.touch, g = navigator.getGamepads?.().find(p => p && p.connected && p.mapping === 'standard') || null, b = (i: number) => !!g && g.buttons[i]?.pressed, was = this.pad, now = g ? g.buttons.map(x => x.pressed || x.value > 0.4) : [], edge = (i: number) => !!now[i] && !was[i]; this.pad = now;
    let ax = g ? g.axes[0] : 0; ax = Math.abs(ax) < 0.14 ? 0 : Math.sign(ax) * Math.pow((Math.abs(ax) - 0.14) / 0.86, 1.25); if (b(14)) ax = -1; if (b(15)) ax = 1;
    const dig = (this.any('ArrowRight', 'KeyD') || t.r ? 1 : 0) - (this.any('ArrowLeft', 'KeyA') || t.l ? 1 : 0);
    if (dig || !ax) { const rev = dig && Math.sign(this.steer) === -dig; this.steer = moveTo(this.steer, dig, dt * (rev ? 26 : dig ? 11.5 : 15)); } else this.steer = moveTo(this.steer, ax, dt * 18);     // digital ramp: a tap nudges, a hold commits within ~90 ms
    const up = this.any('ArrowUp', 'KeyW') || b(0) || now[7] || (t.on && !t.b), dn = this.any('ArrowDown', 'KeyS') || b(1) || now[6] || t.b; this.throttle = dn ? -1 : up ? 1 : 0; this.drift = this.any('ShiftLeft', 'ShiftRight', 'KeyJ') || b(2) || b(5) || t.d;
    this.gasPress = this.pressed('ArrowUp', 'KeyW') || edge(0) || edge(7) || (this.hit.has('tGas')); this.nitroPress = this.pressed('Space', 'ControlLeft', 'ControlRight', 'KeyK', 'KeyX') || edge(3) || edge(4) || this.hit.has('tNitro'); this.respawn = this.pressed('KeyR') || edge(8); this.view = this.pressed('KeyC'); this.back = this.any('KeyV', 'KeyQ') || b(11); this.pause = this.pressed('Escape', 'KeyP') || edge(9); this.ok = this.pressed('Enter') || edge(0); this.hit.clear();
  }
}
