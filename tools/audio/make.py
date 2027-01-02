"""Maakt alle wapengeluiden en schrijft ze in één bestand: public/a/sfx.bin

Gebruik: python3 tools/audio/make.py [map voor wav-bestanden]      (nodig: numpy, scipy, ffmpeg)

Opbouw van een schot: een drukgolf (klap), ruis per frequentieband met elk een eigen uitsterftijd,
een lage dreun, vervorming die de dreun ook op kleine luidsprekers hoorbaar maakt, en galm van een stalen hal.
Geen zuivere tonen: die klinken als speelgoed."""
import json, os, subprocess, sys, tempfile
import numpy as np
from scipy.signal import butter, sosfilt, resample_poly, fftconvolve

SR = 44100
R = np.random.default_rng(9)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/a/sfx.bin')


def T(d):
    return np.arange(int(d * SR)) / SR


def bp(x, lo, hi, o=2):
    hi = min(hi, SR * 0.46)
    s = butter(o, hi, 'low', fs=SR, output='sos') if lo <= 0 else butter(o, [lo, hi], 'band', fs=SR, output='sos')
    return sosfilt(s, x)


def hp(x, f, o=2):
    return sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x)


def lp(x, f, o=2):
    return sosfilt(butter(o, f, 'low', fs=SR, output='sos'), x)


def unit(x):
    return x / (np.abs(x).max() + 1e-9)


def sat(x, k):
    """Vervorming op viervoudige snelheid, zodat er geen valse boventonen terugvouwen"""
    y = np.tanh(resample_poly(x, 4, 1) * k + 0.12) - np.tanh(0.12)
    return resample_poly(y, 1, 4)[: len(x)]


def at(x, t, d):
    """Zet x op tijd t in een stuk van d seconden"""
    y = np.zeros(int(d * SR))
    i = int(t * SR)
    n = min(len(x), len(y) - i)
    if n > 0:
        y[i : i + n] = x[:n]
    return y


def env(t, a, tau):
    return np.minimum(1, t / max(a, 1e-4)) * np.exp(-np.maximum(0, t - a) / tau)


def blast(d, bands):
    """Ruis per band: (laag, hoog, sterkte, uitsterftijd, aanzet)"""
    t = T(d)
    y = np.zeros(len(t))
    for lo, hi, g, tau, *a in bands:
        n = bp(R.standard_normal(len(t)), lo, hi)
        y += n / n.std() * 0.33 * g * env(t, a[0] if a else 0.0005, tau)
    return y


def shock(d, ms):
    """Drukgolf van een ontploffing: harde stoot, daarna onderdruk"""
    t = T(d)
    u = t / (ms / 1000)
    return (1 - u) * np.exp(-1.3 * u)


def thump(d, f0, f1, sweep, tau):
    t = T(d)
    f = f1 + (f0 - f1) * np.exp(-t / sweep)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * env(t, 0.001, tau)


def growl(d, f0, f1, tau, n=5, det=0.02, rough=0.5):
    """Rauwe motor: ontstemde zaagtanden met onregelmatige sterkte"""
    t = T(d)
    y = np.zeros(len(t))
    f = f1 + (f0 - f1) * np.exp(-t / tau)
    w = bp(R.standard_normal(len(t)), 20, 90)
    w = w / w.std() * rough
    for i in range(n):
        ph = np.cumsum(f * (1 + det * R.uniform(-1, 1)) * (1 + 0.02 * w)) / SR + R.random()
        y += 2 * (ph % 1) - 1
    return lp(y / n, 5200) * (1 + 0.5 * w)


def clunk(d, f, tau=0.03, n=9, grit=0.6):
    """Zwaar mechaniek: veel korte, lage, onregelmatige trillingen; dof, geen belletje"""
    t = T(d)
    y = np.zeros(len(t))
    for i in range(n):
        q = f * (1 + i * 0.62 + R.uniform(-0.15, 0.15))
        y += np.sin(2 * np.pi * q * t + R.uniform(0, 6)) * np.exp(-t / (tau / (1 + i * 0.5))) / (1 + i * 0.45)
    return unit(y) * np.minimum(1, t / 0.0006) + blast(d, [(300, 3500, grit, tau * 0.35)])


def arcs(d, rate, lo, hi, ln=0.004):
    """Elektrische ontlading: onregelmatige knetters"""
    y = np.zeros(int(d * SR))
    t = 0.0
    while t < d:
        n = T(ln * R.uniform(0.4, 2.5))
        c = R.standard_normal(len(n)) * np.exp(-n / (ln * 0.4)) * R.uniform(0.3, 1) ** 2
        i = int(t * SR)
        m = min(len(c), len(y) - i)
        y[i : i + m] += c[:m]
        t += R.exponential(1 / rate)
    return unit(bp(y, lo, hi))


def room(x, rt=0.9, wet=0.3, dark=3200, size=1.0, d=None):
    """Stalen hal: losse eerste weerkaatsingen en een galm waarvan het hoog eerder uitsterft. Geeft stereo"""
    n = int((d or len(x) / SR) * SR)
    t = T(max(rt * 1.1, 0.1))
    out = []
    for c in range(2):
        ir = np.zeros(len(t))
        for lo, hi, g, k in ((60, 250, 0.9, 1.0), (250, 1000, 1.0, 0.85), (1000, dark, 0.7, 0.55), (dark, 11000, 0.25, 0.28)):
            b = bp(R.standard_normal(len(t)), lo, hi)
            ir += b / b.std() * g * np.exp(-6.9 * t / (rt * k))
        ir *= np.minimum(1, t / (0.03 * size)) * 0.02
        for e in (0.011, 0.019, 0.031, 0.047, 0.066):
            i = int(e * size * R.uniform(0.85, 1.15) * SR)
            if i < len(ir):
                ir[i] += 0.5 * R.choice([-1, 1]) * np.exp(-e * 16)
        w = lp(fftconvolve(x, ir)[:n], dark * 2)
        dry = np.pad(x, (0, max(0, n - len(x))))[:n]
        out.append(dry + w * wet)
    return np.array(out)


def loop(f, per, over=0.35):
    """Naadloze lus: het eind loopt over in het begin. Bewaart anderhalve ronde, zodat elk stuk van één ronde past"""
    n, o = int(per * SR), int(over * SR)
    x = f(per + over + 0.3)[int(0.3 * SR) :]
    a = np.linspace(0, 1, o)
    y = x[:n].copy()
    y[:o] = x[:o] * np.sqrt(a) + x[n : n + o] * np.sqrt(1 - a)
    return np.tile(y, 2)[: int(n * 1.5)]


S = {}
# Verdeling van de kracht over dreun, laag, midden, hoog en lucht, in procenten. Zonder genoeg midden blijft er op een
# telefoon niets over van de klap; zonder genoeg hoog mist het schot zijn scherpte
BANDS = (55, 140, 480, 2000, 7000)
MIX = {
    'gun': (10, 27, 35, 22, 6),
    'crack': (11, 24, 31, 25, 9),
    'heavy': (17, 32, 31, 16, 4),
    'dull': (10, 36, 38, 14, 2),
    'voice': (2, 20, 44, 28, 6),
}
KIND = {
    'voice': ('mau', 'mpijn', 'mdood', 'mval', 'kau', 'kpijn', 'kdood', 'kval'),
    'crack': ('static', 'shard', 'longwave', 'tether', 'split'),
    'heavy': ('boom', 'boomS', 'implode', 'singularity', 'hole', 'wave', 'comet', 'payload', 'orb', 'field', 'jet'),
    'dull': ('clunk', 'hurt', 'arm', 'swap', 'weapon', 'kill', 'tick', 'empty', 'idle', 'charge', 'fieldshot', 'burn'),
    None: ('adem', 'whiz', 'shatter', 'tumble', 'ric', 'saw'),
}


def balance(x, mix):
    """Trekt de verdeling naar de gewenste mix, zonder voorgalm (minimale fase)"""
    edges = (0, 80, 250, 1000, 4000, SR / 2)
    for _ in range(3):
        P = np.abs(np.fft.rfft(x.mean(0))) ** 2
        f = np.fft.rfftfreq(x.shape[1], 1 / SR)
        e = np.array([P[(f >= a) & (f < b)].sum() for a, b in zip(edges, edges[1:])])
        g = np.clip(0.5 * np.log(np.array(mix) / 100 / (e / e.sum() + 1e-9)), -1.6, 1.9) * 0.8
        n = 4096
        q = np.fft.rfftfreq(n, 1 / SR)
        lg = np.interp(np.log(q + 1), np.log(np.array(BANDS) + 1), g)
        c = np.fft.irfft(lg)
        c[1 : n // 2] *= 2
        c[n // 2 + 1 :] = 0
        h = np.fft.irfft(np.exp(np.fft.rfft(c)))[: n // 2]
        x = np.array([fftconvolve(y, h)[: len(y)] for y in x])
    return x


def add(name, x, loud, lfe=0.0, far=1.0, per=0.0):
    """loud: sterkte van het luidste stuk van 60 ms; lfe: deel naar de subwoofer; far: draagwijdte"""
    x = np.atleast_2d(x)
    x = hp(x, 28)
    kind = next((k for k, v in KIND.items() if name.rstrip('0123456789') in v), 'gun')
    if kind:
        x = balance(x, MIX[kind])
    if not per:
        n = int(0.02 * SR)
        x[:, -n * 4 :] *= np.linspace(1, 0, n * 4)
    m = x.mean(0)
    k = bp(m, 90, 6000)
    w = int(0.06 * SR)
    p = np.sqrt(np.convolve(k * k, np.ones(w) / w, 'same').max())
    x = x / p * loud
    # pieken zacht afvlakken: dat geeft druk zonder hard te kraken
    x = np.where(np.abs(x) > 0.6, np.sign(x) * (0.6 + 0.38 * np.tanh((np.abs(x) - 0.6) / 0.38)), x)
    S[name] = (x, dict(lfe=lfe, far=far, per=per))


# ---------- schoten
for i in range(3):  # Static: zware pulskarabijn
    d = 0.42
    v = R.uniform(0.94, 1.06)
    y = 1.6 * at(shock(0.02, 1.6), 0, d) + 1.5 * thump(d, 210 * v, 52, 0.022, 0.06)
    y += blast(d, [(120, 500, 1.1, 0.045), (500, 2200, 1.0, 0.026), (2200, 8000, 0.55, 0.011)])
    y += 0.9 * growl(d, 420 * v, 75, 0.03) * env(T(d), 0.001, 0.05)
    add(f'static{i}', room(sat(y, 1.9), 0.5, 0.3, 2600), 0.34, 0.35)

d = 0.55
t = T(d)
y = growl(d, 48, 130, 0.25, 7, 0.03, 0.8) * (t / d) ** 1.3
y += 0.5 * arcs(d, 160, 300, 4500) * (t / d) ** 2 + 0.5 * blast(d, [(90, 700, 1, 9, 0.5)])
add('charge', room(sat(y, 2.4), 0.3, 0.2, 2200), 0.2, 0.3)

d = 1.1
y = 2 * at(shock(0.05, 4), 0, d) + 2 * thump(d, 170, 38, 0.05, 0.2)
y += blast(d, [(60, 300, 1.5, 0.16), (300, 1400, 1.1, 0.09), (1400, 6000, 0.6, 0.035)])
y += 0.9 * growl(d, 300, 50, 0.09, 7, 0.05) * env(t := T(d), 0.002, 0.16) + 0.35 * arcs(d, 130, 800, 6000) * np.exp(-t / 0.2)
add('orb', room(sat(y, 2.2), 0.9, 0.4, 2400), 0.42, 0.7, 1.2)

d = 1.0
y = 2 * at(shock(0.05, 4), 0, d) + 1.8 * thump(d, 130, 40, 0.05, 0.16) + blast(d, [(80, 500, 1.4, 0.13), (500, 2800, 1, 0.07), (2800, 9000, 0.4, 0.03)])
y += 0.8 * arcs(d, 210, 500, 7000) * np.exp(-T(d) / 0.16)
add('orbhit', room(sat(y, 2), 0.8, 0.4, 2400), 0.4, 0.6, 1.2)

for i in range(2):  # Shardcaster: kort, log hagelgeweer met doorlaadslag
    d = 1.25
    v = R.uniform(0.95, 1.05)
    y = 3 * at(shock(0.05, 3.2), 0, d) + 2.4 * thump(d, 150 * v, 41, 0.035, 0.13)
    y += blast(d, [(70, 260, 1.9, 0.14), (260, 900, 1.8, 0.085), (900, 3000, 1.4, 0.045), (3000, 10000, 0.8, 0.018)])
    y += 0.8 * at(blast(0.5, [(150, 1200, 1, 0.09)]), 0.028, d)
    y = sat(y, 2.1)
    y += 0.34 * at(clunk(0.16, 170, 0.04), 0.42, d) + 0.42 * at(clunk(0.2, 125, 0.05), 0.58, d)
    add(f'shard{i}', room(y, 1.1, 0.42, 2600), 0.5, 0.85, 1.4)

d = 0.95
t = T(d)
w = 0.55 + 0.45 * np.sign(np.sin(2 * np.pi * np.cumsum(70 + 90 * (1 - np.exp(-t / 0.1))) / SR))
y = 2 * at(shock(0.05, 3.5), 0, d) + 2 * thump(d, 140, 44, 0.04, 0.12) + blast(d, [(100, 700, 1.5, 0.08), (700, 3500, 0.8, 0.03)])
y += 0.9 * blast(d, [(350, 2600, 1, 0.3, 0.03)]) * w
add('disc', room(sat(y, 2), 0.8, 0.35, 2400), 0.42, 0.6, 1.1)

for i in range(2):  # Comet: afschieten en ontbranden van de motor
    d = 1.5
    t = T(d)
    y = 2.6 * at(shock(0.06, 5), 0, d) + 2.4 * thump(d, 120, 36, 0.05, 0.19)
    y += blast(d, [(60, 300, 1.6, 0.17), (300, 1300, 1.1, 0.09), (1300, 5000, 0.5, 0.03)])
    fl = 1 + 0.35 * lp(R.standard_normal(len(t)), 45) * 12
    y += blast(d, [(70, 420, 1.5, 0.42, 0.07), (420, 1700, 1.05, 0.32, 0.09), (1700, 6500, 0.4, 0.2, 0.1)]) * fl
    add(f'comet{i}', room(sat(y, 1.7), 1.2, 0.35, 2400), 0.47, 0.85, 1.4)

for i in range(3):  # Ontploffing
    d = 3.0
    t = T(d)
    y = 4 * at(shock(0.12, 9), 0, d) + 3 * thump(d, 95, 27, 0.11, 0.5) + 1.4 * at(shock(0.1, 6), 0.045 + 0.02 * i, d)
    y += blast(d, [(35, 140, 2.6, 0.62), (140, 500, 2.2, 0.34), (500, 1800, 1.6, 0.16), (1800, 9000, 1.1, 0.05)])
    rum = lp(R.standard_normal(len(t)), 14)
    y += blast(d, [(40, 380, 1.6, 0.85, 0.08)]) * (1 + 0.5 * rum / rum.std())
    y = sat(y, 2.3)
    for _ in range(22):  # brokstukken
        q = R.uniform(0.25, 1.9)
        y += at(clunk(0.12, R.uniform(140, 420), R.uniform(0.008, 0.025), 5, 1.2), q, d) * 0.13 * np.exp(-q) * R.uniform(0.3, 1)
    add(f'boom{i}', room(y, 2.0, 0.45, 2000, 1.6), 0.62, 1, 2.2)

for i in range(2):
    d = 1.5
    y = 3 * at(shock(0.08, 5), 0, d) + 2.2 * thump(d, 130, 38, 0.06, 0.22)
    y += blast(d, [(60, 260, 2, 0.26), (260, 1000, 1.7, 0.13), (1000, 8000, 1.2, 0.045)])
    add(f'boomS{i}', room(sat(y, 2.2), 1.3, 0.42, 2300), 0.5, 0.8, 1.6)

for i in range(2):  # Longwave: een knal als een zweep, met een onweer erachteraan
    d = 2.2
    t = T(d)
    y = 3.6 * at(shock(0.05, 2.4), 0, d) + 2.6 * thump(d, 190, 33, 0.06, 0.3)
    y += blast(d, [(50, 250, 1.8, 0.3), (250, 1100, 1.7, 0.15), (1100, 4000, 1.5, 0.07), (4000, 13000, 1.1, 0.03)])
    y += 1.3 * growl(d, 900, 42, 0.05, 8, 0.05, 0.9) * env(t, 0.001, 0.2)
    y = sat(y, 2.5) + 0.55 * arcs(d, 120, 500, 7000) * np.exp(-t / 0.3) * np.minimum(1, t / 0.03)
    y += 0.2 * at(clunk(0.25, 110, 0.06), 0.85, d)
    add(f'longwave{i}', room(y, 1.8, 0.48, 2600, 1.5), 0.55, 0.9, 2)

for i in range(3):  # Cascade: kokend plasma, kort en vol
    d = 0.42
    v = R.uniform(0.93, 1.07)
    t = T(d)
    y = 1.5 * at(shock(0.02, 2.4), 0, d) + 1.6 * thump(d, 260 * v, 58, 0.03, 0.065)
    y += blast(d, [(140, 700, 1.3, 0.05), (700, 2600, 0.8, 0.032), (2600, 7000, 0.3, 0.014)])
    m = growl(d, 170 * v, 62, 0.05, 4, 0.06, 1.2)
    y += 1.2 * m * (1 + 0.8 * np.sin(2 * np.pi * 47 * t)) * env(t, 0.001, 0.07)
    add(f'cascade{i}', room(sat(y, 2), 0.5, 0.3, 2200), 0.33, 0.35)

d = 1.0
t = T(d)
y = 2 * at(shock(0.05, 5), 0, d) + 2 * thump(d, 150, 42, 0.06, 0.17) + blast(d, [(80, 600, 1.5, 0.15), (600, 2400, 0.9, 0.08)])
y += growl(d, 190, 48, 0.1, 6, 0.06, 1.1) * env(t, 0.002, 0.18)
add('fieldshot', room(sat(y, 2), 0.8, 0.35, 2000), 0.42, 0.6)

d = 1.5
t = T(d)
y = 2 * thump(d, 110, 34, 0.1, 0.3) + blast(d, [(60, 400, 1.8, 0.35, 0.02), (400, 2200, 1.1, 0.25, 0.03), (2200, 7000, 0.4, 0.2, 0.05)])
y += 0.5 * arcs(d, 90, 250, 3500, 0.012) * np.exp(-t / 0.5)
add('field', room(sat(y, 1.8), 1, 0.35, 2200), 0.42, 0.7)

for i in range(2):
    d = 0.5
    y = 1.4 * at(shock(0.02, 2), 0, d) + 1.2 * thump(d, 160, 55, 0.03, 0.05) + blast(d, [(150, 900, 1.4, 0.05), (900, 4500, 0.9, 0.06, 0.004)])
    y += 0.5 * arcs(d, 200, 600, 5000) * np.exp(-T(d) / 0.07)
    add(f'fizz{i}', room(sat(y, 1.8), 0.5, 0.3, 2400), 0.3, 0.2)

for i in range(2):  # Payload: holle buis met een zware stoot
    d = 1.0
    t = T(d)
    y = 2 * at(shock(0.05, 6), 0, d) + 2.8 * thump(d, 185, 47, 0.035, 0.13)
    y += blast(d, [(60, 240, 1.8, 0.11), (240, 800, 1.6, 0.06), (800, 3500, 0.7, 0.022)])
    tube = bp(R.standard_normal(len(t)), 95, 150) * env(t, 0.004, 0.13)
    y = sat(y + 1.2 * tube / tube.std() * 0.3, 2.1) + 0.36 * at(clunk(0.2, 120, 0.045), 0.34, d)
    add(f'payload{i}', room(y, 0.9, 0.38, 2000), 0.46, 0.8, 1.2)

for i in range(3):  # Tether: hoogspanning
    d = 0.3
    t = T(d)
    buzz = growl(d, 100, 92, 1, 3, 0.01, 0.7)
    y = 1.3 * arcs(d, 240, 250, 6500, 0.005) + 1.3 * buzz + 1.2 * at(shock(0.02, 1.8), 0, d) + 0.9 * thump(d, 120, 55, 0.03, 0.07)
    y *= np.minimum(1, t / 0.001) * np.where(t < 0.1, 1, np.exp(-(t - 0.1) / 0.035))
    add(f'tether{i}', room(sat(y, 3), 0.5, 0.25, 2800), 0.29, 0.25)

d = 1.1
t = T(d)
y = 2 * at(shock(0.03, 3), 0, d) + 1.7 * thump(d, 140, 48, 0.04, 0.1) + blast(d, [(120, 900, 1.4, 0.07), (900, 4000, 0.9, 0.04)])
y += 1.1 * at(clunk(0.3, 150, 0.06), 0.11, d)
y += 0.8 * growl(d, 55, 115, 0.25, 5, 0.03, 1) * np.minimum(1, np.maximum(0, t - 0.12) / 0.08) * np.exp(-np.maximum(0, t - 0.5) / 0.15)
add('hook', room(sat(y, 1.8), 0.8, 0.33, 2200), 0.38, 0.5)

for i in range(2):  # Geode: brekend gesteente
    d = 0.9
    y = 2.2 * at(shock(0.04, 4), 0, d) + 2.3 * thump(d, 170, 45, 0.035, 0.12)
    y += blast(d, [(80, 420, 1.7, 0.09), (420, 1700, 1.2, 0.05), (1700, 7000, 0.6, 0.02)])
    y += 0.9 * arcs(d, 320, 350, 4200, 0.009) * np.exp(-T(d) / 0.07)
    add(f'geode{i}', room(sat(y, 2), 0.9, 0.36, 2200), 0.44, 0.7, 1.1)

d = 0.5
y = 1.5 * at(shock(0.03, 3), 0, d) + 1.3 * thump(d, 150, 60, 0.03, 0.06) + 1.4 * arcs(d, 420, 300, 4000, 0.008) * np.exp(-T(d) / 0.06)
add('stick', room(sat(y, 1.7), 0.5, 0.3, 2400), 0.28, 0.2)

d = 1.3
y = np.zeros(int(d * SR))
for _ in range(90):
    q = R.exponential(0.17)
    if q < 1.1:
        f = R.uniform(500, 3600)
        y += at(blast(0.09, [(f, f * 1.9, 1, R.uniform(0.004, 0.025))]), q, d) * R.uniform(0.2, 1) ** 2 * np.exp(-q * 1.5)
add('shatter', room(sat(y + blast(d, [(300, 2500, 1, 0.06)]), 1.8), 1, 0.35, 3000), 0.3, 0)

d = 2.6  # Singularity
t = T(d)
y = 3 * at(shock(0.12, 11), 0, d) + 3 * thump(d, 110, 24, 0.13, 0.7)
y += blast(d, [(35, 160, 2.4, 0.6), (160, 700, 1.8, 0.3), (700, 3000, 1, 0.14), (3000, 9000, 0.6, 0.04)])
y += 1.6 * growl(d, 260, 31, 0.16, 9, 0.07, 1.2) * env(t, 0.003, 0.5)
add('singularity', room(sat(y, 2.4), 2, 0.45, 1900, 1.7), 0.6, 1, 2)

d = 2.0
t = T(d)
u = t / 1.75
g = np.where(u < 1, np.minimum(1, t / 0.05) * (0.35 + 0.65 * u**2), np.maximum(0, 1 - (t - 1.75) / 0.06))
y = 1.6 * growl(d, 34, 74, 1.1, 9, 0.07, 1.2) + 1.2 * blast(d, [(40, 220, 1.5, 9)]) + blast(d, [(250, 1800, 1, 9)]) * u**2
y *= 1 + 0.55 * np.sin(2 * np.pi * np.cumsum(5 + 22 * np.minimum(u, 1) ** 2) / SR)
add('hole', room(sat(y * g, 2.2), 1.2, 0.3, 1800, 1.5), 0.42, 0.8, 1.8)

d = 3.4
t = T(d)
y = 4.5 * at(shock(0.15, 13), 0, d) + 3.4 * thump(d, 120, 22, 0.16, 0.9) + 2 * at(shock(0.1, 7), 0.07, d)
y += blast(d, [(30, 130, 2.8, 0.9), (130, 480, 2.3, 0.45), (480, 1800, 1.7, 0.2), (1800, 9000, 1.3, 0.06)])
y += 1.4 * growl(d, 190, 27, 0.25, 8, 0.07, 1.2) * env(t, 0.002, 0.7)
add('implode', room(sat(y, 2.6), 2.6, 0.5, 1900, 2), 0.66, 1, 3)

d = 1.7
y = 2.6 * at(shock(0.12, 12), 0, d) + 3 * thump(d, 100, 27, 0.1, 0.35)
y += blast(d, [(40, 220, 2.2, 0.35, 0.004), (220, 1200, 1.7, 0.2, 0.012), (1200, 5000, 0.8, 0.12, 0.02)])
add('wave', room(sat(y, 2), 1.5, 0.42, 1900, 1.5), 0.55, 1, 1.6)

# ---------- treffers en mechaniek
for i in range(3):  # raak: dof en vlezig, met een korte krak
    d = 0.16
    y = 1.5 * thump(d, 230, 85, 0.014, 0.028) + blast(d, [(180, 800, 1.5, 0.018), (800, 3200, 1.1, 0.008)])
    add(f'tick{i}', sat(y, 2), 0.3, 0)
d = 0.6
y = 2 * at(shock(0.05, 4), 0, d) + 2.2 * thump(d, 150, 42, 0.04, 0.13) + blast(d, [(120, 700, 1.6, 0.05), (700, 3600, 1.2, 0.02)])
y += at(1.4 * thump(0.3, 110, 40, 0.03, 0.09) + blast(0.3, [(150, 1200, 1, 0.03)]), 0.085, d)
add('kill', room(sat(y, 2.1), 0.5, 0.25, 2200), 0.42, 0.5)
d = 0.35
y = 2 * thump(d, 170, 55, 0.03, 0.06) + blast(d, [(100, 600, 1.7, 0.05), (600, 2000, 0.8, 0.02)])
add('hurt', sat(y, 2), 0.38, 0.2)
for i in range(2):  # granaat op staal: log en dof
    d = 0.45
    add(f'clunk{i}', room(sat(1.3 * clunk(d, 135 * R.uniform(0.9, 1.1), 0.035) + thump(d, 110, 60, 0.03, 0.05), 1.5), 0.6, 0.35, 1900), 0.3, 0.15)
for i in range(2):  # zaagschijf die een muur raakt: schurend
    d = 0.6
    t = T(d)
    y = at(shock(0.02, 2), 0, d) * 1.5 + 1.2 * clunk(d, 210, 0.04) + blast(d, [(600, 4500, 1.5, 0.07), (200, 900, 1, 0.05)]) * (0.55 + 0.45 * np.sign(np.sin(2 * np.pi * 130 * t)))
    add(f'ric{i}', room(sat(y, 1.9), 0.8, 0.35, 2600), 0.34, 0.15)
d = 0.55
add('split', room(sat(1.6 * at(shock(0.03, 3), 0, d) + 1.4 * thump(d, 150, 55, 0.03, 0.07) + blast(d, [(200, 1500, 1.5, 0.05), (1500, 6000, 0.8, 0.02)]), 2), 0.7, 0.35), 0.38, 0.3)
d = 0.5
add('arm', room(sat(clunk(d, 140, 0.05) + 0.8 * growl(d, 50, 95, 0.1) * env(T(d), 0.05, 0.14), 1.8), 0.5, 0.25, 2000), 0.27, 0.1)
d = 0.55
add('weapon', room(sat(at(clunk(0.2, 190, 0.035), 0, d) + 1.3 * at(clunk(0.3, 125, 0.05), 0.15, d), 1.6), 0.5, 0.25, 2400), 0.3, 0.15)
d = 0.3
add('swap', room(sat(0.7 * at(clunk(0.1, 260, 0.018), 0, d) + at(clunk(0.16, 170, 0.03), 0.08, d), 1.4), 0.3, 0.2, 2400), 0.22, 0)
d = 0.12
add('empty', sat(clunk(d, 330, 0.014, 6), 1.3), 0.18, 0)
for i in range(2):  # schot dat vlak langs je hoofd gaat
    d = 0.4
    t = T(d)
    y = 1.6 * at(shock(0.01, 0.8), 0.1, d)
    for lo, hi, g, c in ((1200, 6000, 1, 0.09), (400, 1600, 1, 0.13)):
        y += blast(d, [(lo, hi, g, 9, 0.001)]) * np.exp(-(((t - c) / np.where(t < c, 0.025, 0.055)) ** 2))
    add(f'whiz{i}', room(sat(y, 1.6), 0.4, 0.25, 3200), 0.3, 0)


# ---------- lussen voor wat er door de lucht vliegt
def jet(d):
    t = T(d)
    n = len(t)
    f1 = lp(R.standard_normal(n), 28)
    f1 = 1 + 0.3 * f1 / f1.std()
    cr = arcs(d, 75, 120, 2400, 0.009)  # knetteren van de uitlaat
    y = blast(d, [(45, 170, 1.9, 99), (170, 520, 1.6, 99), (520, 1700, 1.0, 99), (1700, 6500, 0.42, 99)]) * f1
    y += 0.55 * growl(d, 62, 62, 1, 6, 0.05, 1.2) + 1.1 * cr
    return sat(y, 1.5)


def saw(d):
    t = T(d)
    w = 0.5 + 0.5 * np.abs(np.sin(np.pi * 92 * t)) ** 0.5 * np.sign(np.sin(2 * np.pi * 92 * t))
    return sat(blast(d, [(250, 1400, 1.3, 99), (1400, 5200, 0.9, 99)]) * w + 0.8 * growl(d, 92, 92, 1, 4, 0.01), 1.6)


def plasma(d):
    t = T(d)
    return sat(growl(d, 78, 78, 1, 6, 0.06, 1.4) * (1 + 0.6 * np.sin(2 * np.pi * 31 * t)) + blast(d, [(200, 1500, 0.9, 99)]) + 0.6 * arcs(d, 90, 400, 4000), 1.7)


def burn(d):
    return sat(blast(d, [(60, 400, 1.3, 99), (400, 2200, 0.8, 99)]) + 1.3 * arcs(d, 70, 250, 3200, 0.014), 1.6)


def idle(d):
    t = T(d)
    return sat(growl(d, 54, 54, 1, 6, 0.03, 1) * (0.7 + 0.3 * np.sign(np.sin(2 * np.pi * 4 * t))) + blast(d, [(70, 600, 0.9, 99)]), 1.6)


def tumble(d):
    t = T(d)
    return sat(blast(d, [(250, 1300, 1.2, 99)]) * (0.25 + 0.75 * np.maximum(0, np.sin(2 * np.pi * 9 * t)) ** 2), 1.4)


for k, f, per, l, lf in (
    ('jet', jet, 1.5, 0.36, 0.5),
    ('saw', saw, 1.0, 0.3, 0),
    ('plasma', plasma, 1.0, 0.24, 0.1),
    ('burn', burn, 1.5, 0.24, 0.1),
    ('idle', idle, 1.0, 0.22, 0.1),
    ('tumble', tumble, 1.0, 0.16, 0),
):
    add(k, loop(f, per), l, lf, 1, per)

# ---------- stemmen: echte kreten uit Freedoom (BSD-licentie, zie freedoom/COPYING.txt), lager en door een helm
def cry(name, rate, a=0.0, b=9.0):
    """rate onder 1 maakt de stem lager en groter; a en b: stuk van de opname in seconden"""
    f = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'freedoom', f'ds{name}.wav')
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-af', f'atrim={a}:{b}', '-f', 'f32le', '-ac', '1', '-ar', str(int(SR / rate)), '-'], capture_output=True, check=True).stdout
    x = hp(np.frombuffer(raw, '<f4').astype(float), 70)
    x = unit(x)
    # ruis van de oude opname wegdrukken waar niemand roept
    e = np.sqrt(lp(x * x, 25).clip(0))
    x = x * np.clip((e / (e.max() + 1e-9) - 0.03) / 0.08, 0, 1)
    k = np.nonzero(np.abs(x) > 0.03)[0]
    x = x[max(0, k[0] - 200) : k[-1] + 400]
    n = min(len(x), int(0.05 * SR))
    x[-n:] *= np.linspace(1, 0, n)
    return x


def helm(x, machine):
    n = len(x) + int(0.22 * SR)
    x = np.pad(x, (0, n - len(x)))
    t = np.arange(n) / SR
    e = np.sqrt(lp(x * x, 30).clip(0))
    # keelklank een octaaf lager en schorre adem, die met de stem meebewegen
    sub = lp(np.abs(x) - e, 420)
    y = x + 0.7 * unit(sub) * e.max() * 1.2 + 0.1 * bp(R.standard_normal(n), 900, 4200) * e
    if machine:
        y = 0.45 * y + 0.9 * y * np.sign(np.sin(2 * np.pi * 58 * t)) + 0.5 * y * np.sin(2 * np.pi * 173 * t)
        for d, g in ((0.0071, 0.55), (0.0113, 0.4)):
            i = int(d * SR)
            z = np.zeros(n)
            z[i:] = y[:-i]
            y = y + g * z
    y = sat(unit(y), 1.9 if machine else 1.4)
    return room(y, 0.45, 0.22, 2400, 0.8)


for pre, machine in (('m', False), ('k', True)):
    for i, a in enumerate((('noway', 0.95), ('ouch', 0.8), ('plpain', 0.95, 0, 0.3), ('popain', 0.85, 0, 0.26))):
        add(f'{pre}au{i}', helm(cry(*a), machine), 0.27)
    for i, a in enumerate((('plpain', 0.8), ('popain', 0.78), ('podth2', 0.95, 0, 0.45), ('ssdth', 0.72, 0, 0.5))):
        add(f'{pre}pijn{i}', helm(cry(*a), machine), 0.34)
    for i, a in enumerate((('pldeth', 0.74), ('podth3', 0.92), ('podth1', 1.0, 0, 1.45), ('ssdth', 0.7), ('podth2', 0.82))):
        add(f'{pre}dood{i}', helm(cry(*a), machine), 0.38, 0, 1.2)
    add(f'{pre}val', helm(cry('pdiehi', 0.66), machine), 0.34, 0, 1.3)
for i in range(2):  # zware adem in de helm als je bijna uitgeschakeld bent
    d = 1.5
    t = T(d)
    y = np.zeros(len(t))
    for c, w, lo, hi, g in ((0.3, 0.14, 700, 2600, 0.7), (0.92, 0.2, 350, 1700, 1.0)):
        y += bp(R.standard_normal(len(t)), lo, hi) * np.exp(-(((t - c - 0.02 * i) / w) ** 2)) * g * (1 + 0.25 * np.sin(2 * np.pi * 31 * t))
    add(f'adem{i}', room(y, 0.15, 0.2, 2400, 0.5), 0.1)

# ---------- schrijven: lengte van de lijst, de lijst, daarna alle mp3-bestanden achter elkaar
wav = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp()
os.makedirs(wav, exist_ok=True)
idx, body = {}, b''
for k, (x, m) in S.items():
    # alleen echt stereo waar het de speler omringt; lussen en droge tikken zijn mono
    pcm = np.clip(x.T * 32767, -32768, 32767).astype('<i2').tobytes()
    ch = len(x)
    f = os.path.join(wav, k)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', str(ch), '-i', '-', f + '.wav'], input=pcm, check=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f + '.wav', '-c:a', 'libmp3lame', '-b:a', '96k' if ch > 1 else '64k', '-map_metadata', '-1', '-id3v2_version', '0', f + '.mp3'], check=True)
    b = open(f + '.mp3', 'rb').read()
    idx[k] = [len(body), len(b), round(m['lfe'], 2), round(m['far'], 2), m['per']]
    body += b
h = json.dumps(idx, separators=(',', ':')).encode()
open(OUT, 'wb').write(len(h).to_bytes(4, 'little') + h + body)
print(len(S), 'geluiden,', (len(h) + len(body)) // 1024, 'kB')
