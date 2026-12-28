// Alle geluiden worden bij het laden berekend: nul bytes om te downloaden
import type { V3 } from '../sim/math.ts'
import { settings } from '../settings.ts'
type Gen = (c: OfflineAudioContext, o: AudioNode) => void
const noise = (c: BaseAudioContext, s: number) => {
  const b = c.createBuffer(1, Math.ceil(c.sampleRate * s), c.sampleRate),
    d = b.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  const n = c.createBufferSource()
  n.buffer = b
  return n
}
const env = (c: BaseAudioContext, t: number, a: number, pk: number, d: number) => {
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(pk, t + a)
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d)
  return g
}
const osc = (
  c: BaseAudioContext,
  o: AudioNode,
  type: OscillatorType,
  f0: number,
  f1: number,
  t: number,
  d: number,
  g: number,
  a = 0.002
) => {
  const q = c.createOscillator(),
    e = env(c, t, a, g, d)
  q.type = type
  q.frequency.setValueAtTime(f0, t)
  q.frequency.exponentialRampToValueAtTime(Math.max(8, f1), t + d)
  q.connect(e).connect(o)
  q.start(t)
  q.stop(t + a + d + 0.02)
}
const hiss = (
  c: BaseAudioContext,
  o: AudioNode,
  type: BiquadFilterType,
  f0: number,
  f1: number,
  q: number,
  t: number,
  d: number,
  g: number,
  a = 0.001
) => {
  const n = noise(c, d + a + 0.05),
    f = c.createBiquadFilter(),
    e = env(c, t, a, g, d)
  f.type = type
  f.Q.value = q
  f.frequency.setValueAtTime(f0, t)
  f.frequency.exponentialRampToValueAtTime(f1, t + d)
  n.connect(f).connect(e).connect(o)
  n.start(t)
}
const crush = (c: BaseAudioContext, k: number) => {
  const w = c.createWaveShaper(),
    a = new Float32Array(512)
  for (let i = 0; i < 512; i++) {
    const x = i / 256 - 1
    a[i] = Math.tanh(x * k)
  }
  w.curve = a
  return w
}
const G: Record<string, [number, Gen]> = {
  static: [
    0.22,
    (c, o) => {
      const w = crush(c, 2.5)
      w.connect(o)
      osc(c, w, 'square', 900, 140, 0, 0.07, 0.35)
      hiss(c, w, 'bandpass', 4200, 900, 0.8, 0, 0.07, 0.9)
      osc(c, w, 'sine', 210, 60, 0, 0.09, 0.7)
    }
  ],
  charge: [
    0.5,
    (c, o) => {
      osc(c, o, 'sawtooth', 120, 900, 0, 0.42, 0.22, 0.3)
      osc(c, o, 'sine', 300, 1800, 0, 0.42, 0.2, 0.35)
    }
  ],
  orb: [
    0.4,
    (c, o) => {
      const w = crush(c, 3)
      w.connect(o)
      osc(c, w, 'sine', 700, 70, 0, 0.3, 0.9)
      hiss(c, w, 'bandpass', 2500, 300, 1, 0, 0.22, 0.7)
    }
  ],
  shard: [
    0.6,
    (c, o) => {
      const w = crush(c, 4)
      w.connect(o)
      osc(c, w, 'sine', 170, 38, 0, 0.22, 1.1)
      hiss(c, w, 'lowpass', 7500, 500, 0.6, 0, 0.26, 1.1)
      hiss(c, o, 'highpass', 3000, 5200, 0.7, 0.02, 0.09, 0.5)
      osc(c, o, 'square', 2300, 1500, 0.3, 0.035, 0.1)
      osc(c, o, 'square', 1500, 2100, 0.42, 0.04, 0.1)
    }
  ],
  disc: [
    0.5,
    (c, o) => {
      osc(c, o, 'sawtooth', 340, 900, 0, 0.3, 0.3)
      hiss(c, o, 'bandpass', 3500, 6500, 5, 0, 0.34, 0.8)
      osc(c, o, 'sine', 140, 50, 0, 0.12, 0.8)
    }
  ],
  bounce: [
    0.3,
    (c, o) => {
      osc(c, o, 'triangle', 2600, 2200, 0, 0.22, 0.4)
      osc(c, o, 'triangle', 3900, 3600, 0, 0.14, 0.25)
      hiss(c, o, 'highpass', 5000, 7000, 1, 0, 0.05, 0.5)
    }
  ],
  comet: [
    0.9,
    (c, o) => {
      const w = crush(c, 3)
      w.connect(o)
      osc(c, w, 'sine', 130, 34, 0, 0.3, 1.1)
      hiss(c, w, 'lowpass', 2600, 320, 0.7, 0, 0.75, 0.8, 0.01)
      hiss(c, o, 'bandpass', 900, 2600, 1.4, 0.04, 0.5, 0.4, 0.05)
    }
  ],
  boom: [
    1.8,
    (c, o) => {
      const w = crush(c, 5)
      w.connect(o)
      osc(c, w, 'sine', 120, 22, 0, 0.9, 1.3)
      hiss(c, w, 'lowpass', 5200, 120, 0.6, 0, 1.1, 1.3)
      hiss(c, w, 'lowpass', 900, 60, 0.5, 0.06, 1.6, 0.7, 0.04)
      for (let i = 0; i < 9; i++) hiss(c, o, 'bandpass', 1500 + Math.random() * 3500, 900, 6, 0.15 + Math.random() * 0.7, 0.05, 0.22)
    }
  ],
  longwave: [
    1.3,
    (c, o) => {
      const w = crush(c, 4)
      w.connect(o)
      osc(c, w, 'sawtooth', 2600, 90, 0, 0.28, 0.6)
      osc(c, w, 'sine', 190, 30, 0, 0.5, 1.2)
      hiss(c, o, 'bandpass', 7000, 700, 2, 0, 0.9, 0.5)
      osc(c, o, 'sine', 1300, 500, 0.03, 1.0, 0.12)
    }
  ],
  cascade: [
    0.22,
    (c, o) => {
      const w = crush(c, 2)
      w.connect(o)
      osc(c, w, 'sawtooth', 1300, 260, 0, 0.1, 0.3)
      osc(c, w, 'sine', 420, 90, 0, 0.13, 0.7)
      hiss(c, w, 'bandpass', 5200, 1400, 2, 0, 0.1, 0.5)
    }
  ],
  field: [
    1.1,
    (c, o) => {
      osc(c, o, 'sine', 300, 60, 0, 0.35, 0.8)
      hiss(c, o, 'bandpass', 700, 2600, 1.2, 0, 0.9, 0.7, 0.05)
      osc(c, o, 'sawtooth', 95, 82, 0.05, 0.9, 0.16, 0.1)
    }
  ],
  fizz: [
    0.2,
    (c, o) => {
      hiss(c, o, 'bandpass', 3800, 900, 1.5, 0, 0.13, 0.9)
      osc(c, o, 'sine', 600, 140, 0, 0.1, 0.4)
    }
  ],
  payload: [
    0.45,
    (c, o) => {
      const w = crush(c, 3)
      w.connect(o)
      osc(c, w, 'sine', 240, 48, 0, 0.16, 1.2)
      hiss(c, w, 'lowpass', 2400, 260, 0.8, 0, 0.13, 0.9)
      osc(c, o, 'square', 900, 620, 0.2, 0.03, 0.12)
      osc(c, o, 'square', 520, 760, 0.28, 0.03, 0.12)
    }
  ],
  tether: [
    0.17,
    (c, o) => {
      const w = crush(c, 5)
      w.connect(o)
      osc(c, w, 'sawtooth', 110, 128, 0, 0.13, 0.35, 0.01)
      osc(c, w, 'square', 2100, 900, 0, 0.05, 0.12)
      hiss(c, w, 'highpass', 3500, 6000, 1, 0, 0.12, 0.4)
    }
  ],
  hook: [
    0.7,
    (c, o) => {
      hiss(c, o, 'bandpass', 1200, 4200, 3, 0, 0.12, 0.9)
      osc(c, o, 'triangle', 2100, 1700, 0.06, 0.14, 0.4)
      osc(c, o, 'sawtooth', 140, 420, 0.08, 0.55, 0.16, 0.05)
      hiss(c, o, 'bandpass', 2600, 3600, 8, 0.1, 0.5, 0.4, 0.05)
    }
  ],
  geode: [
    0.5,
    (c, o) => {
      osc(c, o, 'sine', 320, 60, 0, 0.16, 1)
      hiss(c, o, 'lowpass', 3200, 400, 0.8, 0, 0.12, 0.8)
      for (const f of [1760, 2637, 3520]) osc(c, o, 'sine', f, f * 0.995, 0.01, 0.4, 0.13)
    }
  ],
  stick: [
    0.45,
    (c, o) => {
      hiss(c, o, 'bandpass', 3000, 1500, 2, 0, 0.05, 0.9)
      for (const f of [2093, 3136, 4699]) osc(c, o, 'sine', f, f, 0, 0.38, 0.2)
    }
  ],
  glass: [
    0.8,
    (c, o) => {
      for (let i = 0; i < 16; i++) {
        const f = 1800 + Math.random() * 5200
        osc(c, o, 'sine', f, f * 0.98, Math.random() * 0.35, 0.12 + Math.random() * 0.2, 0.14)
      }
      hiss(c, o, 'highpass', 5000, 7000, 1, 0, 0.3, 0.4)
    }
  ],
  singularity: [
    1.2,
    (c, o) => {
      const w = crush(c, 3)
      w.connect(o)
      osc(c, w, 'sine', 70, 28, 0, 0.9, 1.3)
      osc(c, w, 'sawtooth', 900, 60, 0, 0.4, 0.35)
      hiss(c, w, 'lowpass', 4000, 120, 0.7, 0, 0.7, 0.9)
    }
  ],
  hole: [
    2,
    (c, o) => {
      osc(c, o, 'sine', 34, 95, 0, 1.7, 1.1, 0.2)
      osc(c, o, 'sawtooth', 60, 190, 0, 1.7, 0.2, 0.4)
      hiss(c, o, 'bandpass', 260, 2400, 2.5, 0, 1.75, 0.9, 0.5)
    }
  ],
  implode: [
    2,
    (c, o) => {
      const w = crush(c, 6)
      w.connect(o)
      osc(c, w, 'sine', 160, 18, 0, 1.4, 1.4)
      hiss(c, w, 'lowpass', 7000, 70, 0.6, 0, 1.3, 1.3)
      osc(c, o, 'sine', 1900, 200, 0, 0.6, 0.25)
    }
  ],
  wave: [
    1,
    (c, o) => {
      osc(c, o, 'sine', 180, 26, 0, 0.7, 1.3)
      hiss(c, o, 'bandpass', 500, 3500, 0.8, 0, 0.6, 1.1, 0.02)
    }
  ],
  warn: [
    1.6,
    (c, o) => {
      for (const t of [0, 0.5, 1]) {
        osc(c, o, 'sawtooth', 220, 330, t, 0.36, 0.3, 0.03)
        osc(c, o, 'square', 110, 165, t, 0.36, 0.18, 0.03)
      }
    }
  ],
  tick: [
    0.09,
    (c, o) => {
      osc(c, o, 'square', 1900, 1500, 0, 0.035, 0.35)
      osc(c, o, 'sine', 950, 900, 0, 0.05, 0.4)
    }
  ],
  kill: [
    0.4,
    (c, o) => {
      osc(c, o, 'square', 620, 610, 0, 0.08, 0.25)
      osc(c, o, 'square', 1240, 1230, 0.08, 0.2, 0.25)
      osc(c, o, 'sine', 90, 40, 0, 0.25, 0.8)
    }
  ],
  hurt: [
    0.25,
    (c, o) => {
      hiss(c, o, 'lowpass', 1400, 200, 1, 0, 0.14, 1)
      osc(c, o, 'sine', 180, 60, 0, 0.16, 0.9)
    }
  ],
  splat: [
    0.6,
    (c, o) => {
      hiss(c, o, 'lowpass', 2200, 180, 3, 0, 0.16, 1.2)
      hiss(c, o, 'bandpass', 700, 260, 4, 0.05, 0.28, 1.1, 0.02)
      for (let i = 0; i < 6; i++) hiss(c, o, 'bandpass', 500 + Math.random() * 900, 220, 7, 0.08 + Math.random() * 0.3, 0.05, 0.8)
      osc(c, o, 'sine', 95, 38, 0, 0.2, 0.8)
    }
  ],
  drip: [
    0.2,
    (c, o) => {
      hiss(c, o, 'lowpass', 1100, 170, 4, 0, 0.09, 1)
      hiss(c, o, 'bandpass', 420, 210, 6, 0.03, 0.08, 0.7)
    }
  ],
  jump: [
    0.16,
    (c, o) => {
      hiss(c, o, 'bandpass', 420, 900, 1.2, 0, 0.09, 0.5, 0.01)
      osc(c, o, 'sine', 120, 200, 0, 0.08, 0.35)
    }
  ],
  land: [
    0.22,
    (c, o) => {
      hiss(c, o, 'lowpass', 700, 120, 1, 0, 0.11, 0.9)
      osc(c, o, 'sine', 95, 45, 0, 0.12, 0.9)
      osc(c, o, 'triangle', 620, 480, 0, 0.05, 0.1)
    }
  ],
  dodge: [
    0.35,
    (c, o) => {
      hiss(c, o, 'bandpass', 700, 3400, 1.6, 0, 0.24, 0.9, 0.03)
    }
  ],
  step: [
    0.12,
    (c, o) => {
      hiss(c, o, 'lowpass', 1100, 240, 1, 0, 0.05, 0.6)
      osc(c, o, 'sine', 130, 70, 0, 0.05, 0.5)
      osc(c, o, 'triangle', 900, 700, 0, 0.03, 0.08)
    }
  ],
  pad: [
    0.8,
    (c, o) => {
      osc(c, o, 'sine', 80, 620, 0, 0.4, 0.9, 0.02)
      hiss(c, o, 'bandpass', 500, 4200, 1.2, 0, 0.55, 0.7, 0.03)
      osc(c, o, 'sawtooth', 60, 240, 0, 0.3, 0.25)
    }
  ],
  health: [
    0.35,
    (c, o) => {
      osc(c, o, 'sine', 520, 530, 0, 0.12, 0.4)
      osc(c, o, 'sine', 780, 790, 0.08, 0.2, 0.4)
    }
  ],
  mega: [
    0.8,
    (c, o) => {
      ;[392, 523, 659, 988].forEach((f, i) => osc(c, o, 'triangle', f, f, i * 0.07, 0.35, 0.35))
      osc(c, o, 'sine', 60, 120, 0, 0.5, 0.5)
    }
  ],
  armor: [
    0.4,
    (c, o) => {
      osc(c, o, 'triangle', 1400, 1100, 0, 0.08, 0.3)
      osc(c, o, 'triangle', 900, 760, 0.07, 0.14, 0.4)
      hiss(c, o, 'highpass', 4000, 2500, 1, 0, 0.06, 0.5)
      osc(c, o, 'sine', 160, 90, 0.06, 0.15, 0.6)
    }
  ],
  weapon: [
    0.4,
    (c, o) => {
      hiss(c, o, 'bandpass', 2600, 1800, 3, 0, 0.05, 0.9)
      osc(c, o, 'square', 420, 300, 0, 0.05, 0.25)
      hiss(c, o, 'bandpass', 1700, 3200, 3, 0.13, 0.06, 1)
      osc(c, o, 'square', 300, 520, 0.13, 0.06, 0.25)
    }
  ],
  swap: [
    0.16,
    (c, o) => {
      hiss(c, o, 'bandpass', 1900, 2700, 3, 0, 0.04, 0.7)
      hiss(c, o, 'bandpass', 2800, 1700, 3, 0.07, 0.04, 0.6)
    }
  ],
  empty: [
    0.08,
    (c, o) => {
      osc(c, o, 'square', 1200, 900, 0, 0.03, 0.2)
    }
  ],
  spawn: [
    0.9,
    (c, o) => {
      osc(c, o, 'sawtooth', 60, 900, 0, 0.5, 0.2, 0.3)
      osc(c, o, 'sine', 1200, 300, 0.3, 0.5, 0.3)
      hiss(c, o, 'bandpass', 600, 5000, 2, 0, 0.6, 0.4, 0.3)
    }
  ],
  ui: [
    0.07,
    (c, o) => {
      osc(c, o, 'square', 700, 900, 0, 0.03, 0.14)
    }
  ],
  horn: [
    1.6,
    (c, o) => {
      for (const f of [110, 165, 220, 111]) osc(c, o, 'sawtooth', f, f * 0.99, 0, 1.4, 0.22, 0.05)
    }
  ],
  hum: [
    4,
    (c, o) => {
      const f = c.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = 190
      f.connect(o)
      for (const [h, g] of [
        [41.25, 0.5],
        [55, 0.5],
        [82.5, 0.22],
        [110.25, 0.14]
      ]) {
        const q = c.createOscillator(),
          a = c.createGain()
        q.type = 'sawtooth'
        q.frequency.value = Math.round(h * 4) / 4
        a.gain.value = g * 0.4
        q.connect(a).connect(f)
        q.start()
      }
    }
  ],
  music: [
    13.714,
    (c, o) => {
      // 140 slagen per minuut, 8 maten, donker en industrieel
      const b = 60 / 140,
        w = crush(c, 2)
      w.connect(o)
      const R = [36.7, 36.7, 43.65, 32.7]
      for (let i = 0; i < 32; i++) {
        osc(c, w, 'sine', 140, 40, i * b, 0.16, 0.9)
        if (i % 2) {
          hiss(c, o, 'bandpass', 1900, 1300, 0.8, i * b, 0.13, 0.5)
          osc(c, o, 'triangle', 240, 150, i * b, 0.08, 0.3)
        }
        for (let k = 0; k < 4; k++) {
          const t = (i + k / 4) * b,
            r = R[i >> 3] * (k === 3 && i % 4 === 3 ? 1.5 : 1)
          if (k || i % 4 === 0) {
            const q = c.createOscillator(),
              f = c.createBiquadFilter(),
              e = env(c, t, 0.004, 0.3, 0.1)
            q.type = 'sawtooth'
            q.frequency.value = r * 2
            f.type = 'lowpass'
            f.Q.value = 7
            f.frequency.setValueAtTime(260 + 500 * (0.5 + 0.5 * Math.sin(i * 0.4 + k)), t)
            f.frequency.exponentialRampToValueAtTime(120, t + 0.1)
            q.connect(f).connect(e).connect(w)
            q.start(t)
            q.stop(t + 0.12)
          }
          hiss(c, o, 'highpass', 8000, 9000, 1, t, 0.025, k % 2 ? 0.12 : 0.05)
        }
      }
      for (let i = 0; i < 4; i++)
        for (const m of [4, 4.76, 6]) osc(c, o, 'sawtooth', R[i] * m, R[i] * m * 1.003, i * 8 * b, 7.6 * b, 0.035, 0.6)
    }
  ]
}
export class Audio {
  c: AudioContext | null = null
  b: Record<string, AudioBuffer> = {}
  out!: GainNode
  mus!: GainNode
  amb!: GainNode
  ear: V3 = [0, 0, 0]
  yaw = 0
  live = 0
  last: Record<string, number> = {}
  /** Moet na een tik of toets, anders houdt de browser het geluid tegen */
  async start() {
    if (this.c) {
      if (this.c.state !== 'running') void this.c.resume()
      return
    }
    const c = (this.c = new AudioContext({ latencyHint: 'interactive' }))
    void c.resume()
    const l = c.createDynamicsCompressor()
    l.threshold.value = -14
    l.ratio.value = 8
    l.release.value = 0.12
    this.out = c.createGain()
    this.mus = c.createGain()
    this.amb = c.createGain()
    this.amb.gain.value = 0.5
    this.amb.connect(this.out)
    this.mus.connect(l)
    this.out.connect(l)
    l.connect(c.destination)
    this.volume()
    for (const [k, [d, g]] of Object.entries(G)) {
      const sr = k === 'music' || k === 'hum' ? 22050 : 32000,
        o = new OfflineAudioContext(1, Math.ceil(d * sr), sr),
        m = o.createGain()
      m.gain.value = 0.5
      m.connect(o.destination)
      g(o, m)
      this.b[k] = await o.startRendering()
      if (k === 'hum' || k === 'music') {
        const s = c.createBufferSource()
        s.buffer = this.b[k]
        s.loop = true
        s.connect(k === 'hum' ? this.amb : this.mus)
        s.start()
      }
    }
  }
  volume() {
    if (!this.c) return
    this.out.gain.value = settings.volume
    this.mus.gain.value = settings.music * settings.volume * 0.55
  }
  play(k: string, vol = 1, p?: V3, rate = 1) {
    const c = this.c,
      b = this.b[k]
    if (!c || !b || c.state !== 'running' || this.live > 28) return
    let g = vol,
      pan = 0,
      lp = 0
    if (p) {
      const x = p[0] - this.ear[0],
        y = p[1] - this.ear[1],
        z = p[2] - this.ear[2],
        d = Math.hypot(x, y, z)
      g *= Math.min(1, 7 / (5 + d)) * Math.max(0, 1 - d / 75)
      if (g < 0.012) return
      pan = d > 0.5 ? ((x * Math.cos(this.yaw) - z * Math.sin(this.yaw)) / d) * 0.8 : 0
      lp = d > 14 ? 9000 * Math.exp(-d / 28) + 500 : 0
    }
    const t = c.currentTime
    if (t - (this.last[k] ?? -1) < 0.012) return
    this.last[k] = t
    const s = c.createBufferSource(),
      a = c.createGain()
    s.buffer = b
    s.playbackRate.value = rate * (0.96 + Math.random() * 0.08)
    a.gain.value = g
    let n: AudioNode = s
    if (lp) {
      const f = c.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = lp
      n = n.connect(f)
    }
    n = n.connect(a)
    if (pan) {
      const q = c.createStereoPanner()
      q.pan.value = pan
      n = n.connect(q)
    }
    n.connect(this.out)
    this.live++
    s.onended = () => {
      this.live--
      a.disconnect()
    }
    s.start()
  }
  private voice?: SpeechSynthesisVoice
  say(t: string) {
    if (!settings.voice || !('speechSynthesis' in window) || settings.volume < 0.02) return
    try {
      if (speechSynthesis.speaking) speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(t)
      u.lang = 'en-US'
      u.pitch = 0.15
      u.rate = 0.92
      u.volume = settings.volume
      const v = (this.voice ??= speechSynthesis
        .getVoices()
        .find(v => v.lang.startsWith('en') && /male|david|daniel|google uk english male/i.test(v.name)))
      if (v) u.voice = v
      speechSynthesis.speak(u)
    } catch {
      /* geen stem */
    }
  }
  suspend(s: boolean) {
    if (this.c) void (s ? this.c.suspend() : this.c.resume())
  }
}
