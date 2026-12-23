"""All music and sound effects are synthesised here (numpy) and encoded with ffmpeg."""
import numpy as np, os, subprocess, sys, wave
from scipy.signal import butter, sosfilt, fftconvolve, lfilter
SR = 44100; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web', 'public', 'audio'); os.makedirs(OUT, exist_ok=True); rng = np.random.default_rng(7)
T = lambda s: np.arange(int(s * SR)) / SR
def save(n, x, br='128k', peak=.89):
    x = np.asarray(x, float); x = x / (np.abs(x).max() + 1e-9) * peak; st = x if x.ndim == 2 else np.stack([x, x], 1) if False else x[:, None]; p = os.path.join(OUT, n + '.wav')
    with wave.open(p, 'wb') as w: w.setnchannels(st.shape[1]); w.setsampwidth(2); w.setframerate(SR); w.writeframes((st * 32767).astype('<i2').tobytes())
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', p, '-b:a', br, os.path.join(OUT, n + '.mp3')], check=True); os.remove(p)
def filt(x, f, kind='low', o=2): return sosfilt(butter(o, np.clip(np.asarray(f, float) / (SR / 2), 1e-4, .99), kind, output='sos'), x, axis=0)
def saw(f, t, ph=0): p = (f * t + ph) % 1; return 2 * p - 1
def env(t, a=.005, d=.2, s=.0, L=None, r=.03):
    e = np.minimum(1, t / a) * (s + (1 - s) * np.exp(-np.maximum(0, t - a) / d)); 
    if L is not None: e *= np.clip(1 - (t - L) / r, 0, 1)
    return e
noise = lambda n: rng.uniform(-1, 1, n)
def sweep_lp(x, f0, f1, tau, res=.0):
    """one-pole pair with moving cutoff"""
    n = len(x); t = np.arange(n) / SR; f = f1 + (f0 - f1) * np.exp(-t / tau); y = np.zeros(n); B = 256; z = np.zeros((1, 2))
    for i in range(0, n, B): s = butter(2, min(f[i], SR * .45) / (SR / 2), output='sos'); y[i:i + B], z = sosfilt(s, x[i:i + B], zi=z)
    return y
_c = {}
def memo(f):
    def g(*a):
        k = (f.__name__,) + a
        if k not in _c: _c[k] = f(*a)
        return _c[k]
    return g
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
@memo
def kick(): t = T(.34); return np.sin(2 * np.pi * (48 * t + 34 * (1 - np.exp(-t * 32)))) * np.exp(-t * 9) + noise(len(t)) * np.exp(-t * 400) * .4
@memo
def snare(): t = T(.24); return filt(noise(len(t)), 1400, 'high') * np.exp(-t * 20) * .8 + np.sin(2 * np.pi * 190 * t) * np.exp(-t * 26) * .7
@memo
def clap(): t = T(.26); e = sum(np.where(t > d, np.exp(-(t - d) * (90 if d < .03 else 18)), 0) for d in (0, .011, .022, .032)); return filt(filt(noise(len(t)), 900, 'high'), 6500) * e
@memo
def hat(o): t = T(.3 if o else .06); return filt(noise(len(t)), 7500, 'high') * np.exp(-t * (11 if o else 70))
@memo
def crash(): t = T(1.8); return filt(noise(len(t)), 4200, 'high') * np.exp(-t * 2.6)
@memo
def tom(m): t = T(.3); return np.sin(2 * np.pi * (hz(m) * t + 12 * (1 - np.exp(-t * 20)))) * np.exp(-t * 10)
@memo
def bass(m, L, dirty): t = T(L + .05); f = hz(m); x = saw(f, t) * .6 + saw(f * 1.006, t, .3) * .4 + np.sign(np.sin(2 * np.pi * f * t)) * .3; y = sweep_lp(x, 1800 if dirty else 900, 240, .09) + np.sin(2 * np.pi * f * t) * .7; return np.tanh(y * 1.4) * env(t, .004, .5, .6, L)
@memo
def lead(m, L): t = T(L + .09); f = hz(m) * (1 + .004 * np.sin(2 * np.pi * 5.6 * t) * np.clip((t - .14) * 6, 0, 1)); ph = np.cumsum(np.broadcast_to(f, t.shape)) / SR; x = sum(2 * ((ph * d + k * .37) % 1) - 1 for k, d in enumerate((.993, .9975, 1, 1.0028, 1.0075))) / 5 + .35 * np.sign(np.sin(2 * np.pi * ph)); return sweep_lp(x, 6500, 2600, .12) * env(t, .006, .5, .72, L, .08)
@memo
def pluck(m, L): t = T(.5); f = hz(m); x = saw(f, t) * .5 + saw(f * 1.004, t, .2) * .5; return sweep_lp(x, 5200, 500, .05) * np.exp(-t * 8)
@memo
def bell(m, L): t = T(1.1); f = hz(m); return (np.sin(2 * np.pi * f * t + 1.6 * np.sin(2 * np.pi * f * 3.01 * t) * np.exp(-t * 7)) * .7 + .25 * np.sin(2 * np.pi * f * 2 * t)) * np.exp(-t * 4.6) * np.minimum(1, t * 400)
@memo
def ep(m, L): t = T(L + .5); f = hz(m); return (np.sin(2 * np.pi * f * t + .9 * np.sin(2 * np.pi * f * t) * np.exp(-t * 4) + .35 * np.sin(2 * np.pi * f * 14 * t) * np.exp(-t * 28))) * env(t, .004, .9, .25, L, .4)
@memo
def pad(m, L): t = T(L + .3); f = hz(m); return filt(sum(saw(f * d, t, k * .31) for k, d in enumerate((.995, 1, 1.006))) / 3, 1500) * np.clip(t / .12, 0, 1) * np.clip(1 - (t - L) / .3, 0, 1)
def verb(x, s=1.6, mix=.2, pre=.018): n = int(s * SR); ir = np.stack([noise(n), noise(n)], 1) * np.exp(-np.arange(n) / SR * 4.2 / s)[:, None]; ir = filt(filt(ir, 5200), 260, 'high'); ir /= np.sqrt((ir ** 2).sum(0)); w = fftconvolve(x, ir, axes=0)[:len(x)]; w = np.roll(w, int(pre * SR), 0); return x + w * mix

MAJ = [0, 2, 4, 5, 7, 9, 11]; MIN = [0, 2, 3, 5, 7, 8, 10]
def deg(sc, root, d): o, k = divmod(d, 7); return root + 12 * o + sc[k]
CH = lambda sc, root, d, n=3: [deg(sc, root, d + 2 * k) for k in range(n)]
_ = None
SONGS = {
 'menu': dict(bpm=108, root=65, sc=MAJ, style='funk', A=[3, 4, 2, 5, 3, 4, 0, 0], B=[5, 3, 0, 4, 5, 3, 4, 4],
   mA=[[4, _, 5, _, 7, _, 5, 4], [_, 4, _, 2, 1, _, 2, _], [4, _, 5, _, 7, _, 8, 9], [_, 7, _, _, 5, _, _, _], [4, _, 5, _, 7, _, 5, 4], [_, 4, _, 8, 7, _, 6, _], [7, _, _, 4, _, 5, 4, 2], [0, _, _, _, _, _, 1, 2]],
   mB=[[9, _, _, 8, _, 7, _, _], [7, _, _, 5, _, 4, _, _], [4, _, 5, _, 7, _, 9, _], [8, _, _, _, 6, _, _, _], [9, _, _, 8, _, 7, _, 9], [10, _, _, 9, _, 7, _, _], [8, _, 7, _, 6, _, 4, _], [6, _, _, _, 8, _, _, _]]),
 'forest': dict(bpm=158, root=60, sc=MAJ, style='euro', A=[3, 4, 2, 5, 3, 4, 0, 0], B=[5, 3, 0, 4, 5, 3, 4, 4],
   mA=[[5, 5, _, 4, 5, _, 7, _], [6, _, 4, _, 1, _, 4, _], [4, 4, _, 3, 4, _, 6, _], [7, _, 6, _, 5, _, 2, _], [5, 5, _, 4, 5, _, 7, 8], [9, _, 8, _, 7, _, 6, _], [7, _, _, 4, 5, _, 4, 2], [0, _, _, _, 4, 5, 6, 7]],
   mB=[[9, _, _, 8, _, _, 7, _], [8, _, 7, _, 5, _, _, _], [4, _, 5, _, 7, _, _, 9], [8, _, _, _, 6, 7, 8, _], [9, _, _, 8, _, _, 9, _], [11, _, 10, _, 9, _, 7, _], [8, _, 8, _, 9, _, 8, _], [6, _, 7, _, 8, _, 9, _]]),
 'snow': dict(bpm=150, root=62, sc=MAJ, style='bell', A=[0, 4, 5, 3, 0, 4, 3, 4], B=[3, 4, 5, 5, 3, 4, 0, 0],
   mA=[[4, _, 7, _, 9, _, 7, _], [8, _, 6, _, 4, _, 6, _], [7, _, 9, _, 12, _, 9, _], [10, _, 9, _, 7, _, _, _], [4, _, 7, _, 9, _, 11, _], [13, _, 11, _, 8, _, 11, _], [10, 9, 7, _, 5, _, 7, _], [8, _, _, _, 6, 7, 8, _]],
   mB=[[12, _, _, 10, _, _, 9, _], [8, _, _, 9, _, _, 11, _], [9, _, _, 7, _, _, 9, _], [12, _, _, _, 11, _, 9, _], [10, _, _, 12, _, _, 10, _], [11, _, _, 9, _, _, 8, _], [7, _, 4, _, 7, _, 9, _], [7, _, _, _, 4, 5, 6, _]]),
 'city': dict(bpm=142, root=57, sc=MIN, style='synth', A=[0, 5, 2, 6, 0, 5, 3, 4], B=[5, 6, 0, 0, 5, 6, 2, 4],
   mA=[[7, _, 7, 9, _, 7, _, 4], [5, _, _, 4, _, 5, 7, _], [9, _, 9, 11, _, 9, _, 6], [8, _, _, 6, _, 4, 6, _], [7, _, 7, 9, _, 11, _, 9], [12, _, _, 11, _, 9, 7, _], [10, _, 9, _, 7, _, 5, _], [6, _, _, _, 8, _, 9, _]],
   mB=[[12, _, _, _, 11, _, 9, _], [8, _, _, _, 11, _, 13, _], [14, _, _, 11, _, _, 9, _], [11, _, _, _, _, _, 7, 9], [12, _, _, _, 14, _, 12, _], [13, _, _, 11, _, _, 8, _], [9, _, 11, _, 12, _, 11, _], [8, _, _, _, 11, _, 13, _]]),
}
def song(name):
    s = SONGS[name]; b = 60 / s['bpm']; e8 = b / 2; bars = 32; L = bars * 4 * b; N = int(round(L * SR)); bus = {k: np.zeros((N + SR * 3, 2)) for k in ('drum', 'bass', 'mus', 'lead')}
    def put(bn, x, t, g=1., pan=0.): i = int(round(t * SR)); n = min(len(x), len(bus[bn]) - i); a = (pan + 1) * np.pi / 4; bus[bn][i:i + n, 0] += x[:n] * g * np.cos(a) * 1.414; bus[bn][i:i + n, 1] += x[:n] * g * np.sin(a) * 1.414
    st, sc, root = s['style'], s['sc'], s['root']; kicks = []
    for bar in range(bars):
        t0 = bar * 4 * b; sec = (bar // 8) % 4; second = sec in (2, 3); pr = (s['B'] if second else s['A'])[bar % 8]; mel = (s['mB'] if second else s['mA'])[bar % 8]; ch = CH(sc, root, pr); lo = deg(sc, root, pr) - 24; lo = lo - 12 if lo > 45 else lo; fill = bar % 8 == 7
        if bar % 8 == 0: put('drum', crash(), t0, .33, .2)
        for q in range(4):
            if st in ('euro', 'synth', 'bell'): put('drum', kick(), t0 + q * b, .95); kicks.append(t0 + q * b)
            elif q in (0, 2): put('drum', kick(), t0 + q * b + (0 if q == 0 else 0), .95); kicks.append(t0 + q * b)
            if q % 2 == 1: put('drum', snare(), t0 + q * b, .5); put('drum', clap(), t0 + q * b, .42, .1)
        if st == 'funk': put('drum', kick(), t0 + 2.5 * b - e8 * 0, .6); [put('drum', hat(0), t0 + k * b / 4, .20 + .1 * (k % 4 == 2), .3) for k in range(16)]
        else: [put('drum', hat(k % 2), t0 + k * e8, .24 if k % 2 else .15, .25) for k in range(8)]; [put('drum', hat(0), t0 + k * b / 4, .08, -.3) for k in range(16)]
        if fill: [put('drum', tom(57 - 3 * k), t0 + 3 * b + k * b / 4, .5, k * .3 - .4) for k in range(4)]; [put('drum', snare(), t0 + 3 * b + k * b / 4, .28) for k in range(4)]
        # bass
        if st == 'euro': [put('bass', bass(lo + (12 if k % 2 else 0), e8 * .85, 1), t0 + k * e8, .62) for k in range(8)]
        elif st == 'synth': [put('bass', bass(lo, b / 4 * .8, 1), t0 + k * b / 4, .62 if k % 4 else .25) for k in range(16)]
        elif st == 'bell': [put('bass', bass(lo + o, d * .9, 0), t0 + x * e8, .66) for x, d, o in ((0, b * .75, 0), (1.5, b * .25, 0), (3, e8, 12), (4, b * .75, 0), (6, e8, 7), (7, e8, 12))]
        else: [put('bass', bass(lo + o, d, 0), t0 + x * b, .7) for x, d, o in ((0, b * .4, 0), (.75, b * .2, 0), (1.5, b * .3, 12), (2, b * .3, 0), (2.75, b * .2, 7), (3.25, b * .2, 10 if sc is MIN else 9), (3.5, b * .3, 12))]
        # harmony
        if st == 'funk': [[put('mus', ep(n + (12 if n < 62 else 0), b * d), t0 + x * b, .16, -.25) for n in CH(sc, root - 0, pr, 4)] for x, d in ((0, .9), (1.5, .3), (2.75, .5))]
        else: [put('mus', pad(n if n > 57 else n + 12, 4 * b), t0, .11 if st != 'synth' else .14, p) for n, p in zip(CH(sc, root, pr, 4), (-.6, .6, -.3, .3))]
        arp = [0, 1, 2, 1, 3, 2, 1, 2]
        if st == 'euro': [[put('mus', pluck(n + 12, .2), t0 + k * e8, .15, .35) for n in ch] for k in (1, 3, 5, 7)]
        if st in ('synth', 'bell') or (st == 'euro' and second): [put('mus', (bell if st == 'bell' else pluck)(CH(sc, root + 12, pr, 4)[arp[k % 8]], .2), t0 + k * b / 4, .13 if st != 'bell' else .10, .5 * (-1) ** k) for k in range(16)]
        # melody, doubled an octave up / a third above on repeats
        quiet = name == 'menu' and sec == 0
        for k, d in enumerate(mel):
            if d is None: continue
            n = 1
            while k + n < 8 and mel[k + n] is None: n += 1
            ln = min(n, 4) * e8 * .92; m = deg(sc, root + 12 if st != 'synth' else root + 12, d); inst = {'funk': bell, 'bell': bell}.get(st, lead); put('lead', inst(m, ln), t0 + k * e8, .34 if inst is lead else .3)
            if st == 'bell': put('lead', lead(m, ln), t0 + k * e8, .17)
            if sec in (1, 3) and st != 'funk': put('lead', lead(deg(sc, root + 12, d + 2), ln), t0 + k * e8, .13, .4)
            if st == 'funk' and sec in (1, 3): put('lead', pluck(m + 12, ln), t0 + k * e8, .12, .3)
    duck = np.ones(N + SR * 3); 
    for k in kicks: i = int(k * SR); w = int(.2 * SR); seg = 1 - .5 * np.exp(-np.arange(w) / SR * 14); duck[i:i + w] = np.minimum(duck[i:i + w], seg)
    d8 = int(b * .75 * SR); ld = bus['lead']; ld2 = ld.copy(); ld2[d8:] += ld[:-d8][:, ::-1] * .28; ld2[2 * d8:] += ld[:-2 * d8] * .13
    x = bus['drum'] * .95 + verb(bus['bass'], .3, .03) * duck[:, None] * .8 + verb(bus['mus'], 1.8, .35) * duck[:, None] + verb(ld2, 1.5, .22) * .95
    x[:len(x) - N] += x[N:]; x = x[:N]                         # wrap tails so the loop is seamless
    x = filt(np.concatenate([x[-SR // 2:], x]), 32, 'high')[SR // 2:]; x = np.tanh(x / np.percentile(np.abs(x), 99.7) * 1.05); P = SR // 5
    save('music_' + name, np.concatenate([x[-P:], x, x[:P]]), '160k', .86); print(name, round(L, 3), 's')

def loopx(x, s=.12): n = int(s * SR); w = np.linspace(0, 1, n); y = x[:-n].copy(); y[:n] = y[:n] * np.sqrt(w) + x[-n:] * np.sqrt(1 - w); return y
def loopsave(n, x): P = SR // 10; save(n, np.concatenate([x[-P:], x, x[:P]]), '128k', .85)
def engine(f, bright, rough):  # firing pulses through a pipe resonance; integer cycles => seamless
    n = 44100; t = np.arange(n) / SR; f = round(f); ph = (f * t) % 1; x = np.exp(-ph * 9) * (1 + .25 * np.sin(2 * np.pi * f / 2 * t)) - .3 * np.exp(-((ph - .5) % 1) * 12); jit = filt(np.tile(noise(n), 3), 400)[n:2 * n] * rough; x = x * (1 + jit); x = np.tile(x - x.mean(), 3); y = filt(x, 500 * bright) + .8 * filt(filt(x, 1500 * bright), 700 * bright, 'high') + .3 * filt(x, [90, 220], 'band'); y = y[n:2 * n]; return np.tanh(y / np.abs(y).max() * 1.9)
def sfx():
    loopsave('engine_lo', engine(58, .8, 2.0)); loopsave('engine_mid', engine(112, 1.3, 1.3)); loopsave('engine_hi', engine(196, 2.2, .8))
    t = T(2.2); x = filt(noise(len(t)), [700, 3200], 'band') * .5; sq = sum(np.sin(2 * np.pi * np.cumsum(f * (1 + .02 * filt(noise(len(t)), 9) * 14)) / SR) * a for f, a in ((880, .5), (1175, .35), (1764, .2))); loopsave('skid', loopx(x + sq * .34 * (1 + .4 * filt(noise(len(t)), 25) * 9)))
    x = filt(noise(len(t)), 900) * 1.2 + filt(noise(len(t)), [60, 180], 'band') * 2.2; loopsave('boost_loop', loopx(np.tanh(x * 1.6))); loopsave('wind', loopx(filt(noise(len(t)), [250, 1400], 'band') * (1 + .4 * filt(noise(len(t)), 3) * 20)))
    t = T(4); c = filt(noise(len(t)), [400, 2600], 'band') * (1 + .5 * filt(noise(len(t)), 5) * 16); loopsave('crowd', loopx(c, .4))
    t = T(1.25); x = sweep_lp(noise(len(t)), 300, 5200, .35) * np.exp(-t * 2.1) * np.minimum(1, t * 60) + np.sin(2 * np.pi * (60 * t + 90 * t * t)) * np.exp(-t * 3) * .6 + kick()[:len(t)].tolist().__len__() * 0; x[:len(kick())] += kick() * 1.0; save('nitro', np.tanh(x * 1.7))
    t = T(.5); x = filt(noise(len(t)), 1500, 'high') * np.exp(-t * 9) * .6 + np.sin(2 * np.pi * (500 * t + 900 * t * t)) * np.exp(-t * 7) * .5; save('mini', x)
    t = T(.8); save('pad', filt(noise(len(t)), 2600) * np.exp(-t * 4) * .6 + saw(110 * 1, t + .5 * t * t) * np.exp(-t * 4) * .4)
    def seq(notes, step, ins, tail=.6, g2=0): N = int((step * len(notes) + tail) * SR); y = np.zeros(N); [y.__setitem__(slice(int(i * step * SR), int(i * step * SR) + len(z)), y[int(i * step * SR):int(i * step * SR) + len(z)] + z) for i, m in enumerate(notes) if m for z in [ins(m, step * .9)[:N - int(i * step * SR)]]]; return y
    save('tank', seq([79, 84, 88, 91], .055, bell)); save('pickup', seq([76, 79, 83, 88], .05, pluck, .4)); save('lap', seq([72, 76, 79, 84], .09, bell)); save('final', seq([72, 72, 72, 77, _, 79, _, 81, 84], .085, lead, .5)); save('finish', seq([67, 72, 76, 79, _, 76, 79, 84, 84, 84], .1, lead, .9) + seq([55, 60, 64, 67, _, 64, 67, 72, 72, 72], .1, lead, .9) * .7)
    t = T(.28); save('count', (np.sin(2 * np.pi * 660 * t) + .4 * np.sign(np.sin(2 * np.pi * 660 * t))) * np.exp(-t * 9) * np.minimum(1, t * 300)); t = T(.9); save('go', (np.sin(2 * np.pi * 1320 * t) + .4 * np.sign(np.sin(2 * np.pi * 1320 * t)) + .5 * np.sin(2 * np.pi * 1980 * t)) * np.exp(-t * 3.6) * np.minimum(1, t * 300))
    t = T(.45); save('wall', np.tanh((filt(noise(len(t)), 1800) * np.exp(-t * 13) * 1.6 + np.sin(2 * np.pi * (70 * t + 6 * (1 - np.exp(-t * 30)))) * np.exp(-t * 14) + filt(noise(len(t)), [2200, 4200], 'band') * np.exp(-t * 22)) * 1.8)); t = T(.22); save('bump', np.sin(2 * np.pi * (110 * t + 7 * (1 - np.exp(-t * 40)))) * np.exp(-t * 20) + filt(noise(len(t)), 2400) * np.exp(-t * 45))
    t = T(.35); save('land', np.sin(2 * np.pi * (52 * t + 5 * (1 - np.exp(-t * 26)))) * np.exp(-t * 13) + filt(noise(len(t)), 900) * np.exp(-t * 18) * .9); t = T(.14); save('hop', np.sin(2 * np.pi * (190 * t + 900 * t * t)) * np.exp(-t * 22) + filt(noise(len(t)), 3000, 'high') * np.exp(-t * 60) * .5)
    t = T(1.5); save('explode', np.tanh((sweep_lp(noise(len(t)), 5200, 120, .22) * np.exp(-t * 2.6) * 2.4 + np.sin(2 * np.pi * (38 * t + 14 * (1 - np.exp(-t * 12)))) * np.exp(-t * 4)) * 1.7)); t = T(.9); save('missile', filt(noise(len(t)), 3200) * np.minimum(1, t * 14) * np.exp(-t * 2.6) + saw(240 + 0, t * (1 + t)) * .16 * np.exp(-t * 2.4))
    t = T(1.0); x = filt(noise(len(t)), 2600) * np.exp(-t * 6); [x.__setitem__(slice(i, None), x[i:] + (np.sin(2 * np.pi * (f * t + f * 1.6 * t * t)) * np.exp(-t * 26) * .3)[:len(x) - i]) for i, f in ((int(rng.uniform(.05, .7) * SR), rng.uniform(300, 900)) for _q in range(12))]; save('splash', x); t = T(.8); save('spin', np.sin(2 * np.pi * np.cumsum(720 - 480 * t / .8 + 90 * np.sin(2 * np.pi * 9 * t)) / SR) * np.exp(-t * 2.2)); t = T(.9); save('shield', sum(np.sin(2 * np.pi * f * t + 2 * np.sin(2 * np.pi * 6 * t)) for f in (659, 988, 1319)) * np.sin(np.pi * np.minimum(1, t / .9)) ** .6)
    t = T(.05); save('click', np.sin(2 * np.pi * 1500 * t) * np.exp(-t * 90)); t = T(.03); save('hover', np.sin(2 * np.pi * 2100 * t) * np.exp(-t * 160), peak=.4); save('overtake', seq([81, 88], .06, bell, .35)); save('cw', seq([84, 88, 91, 96], .045, bell, .6)); t = T(.4); save('throw', filt(noise(len(t)), [500, 2600], 'band') * np.sin(np.pi * t / .4) ** 2); save('drop', np.sin(2 * np.pi * (520 * t - 380 * t * t)) * np.exp(-t * 9)); t = T(.5); save('alarm', np.sign(np.sin(2 * np.pi * np.where(t % .25 < .125, 1250, 930) * t)) * .5 * np.where(t % .25 < .22, 1, 0)); print('sfx ok')
a = sys.argv[1]; song(a) if a in SONGS else sfx()
