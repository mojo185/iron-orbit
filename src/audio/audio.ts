// Wapengeluiden komen uit a/sfx.bin (gemaakt door tools/audio/make.py); stappen, oppakken en muziek worden op het toestel berekend
import type { V3 } from '../sim/math.ts'
import { settings } from '../settings.ts'
import { SPEAKERS, doppler, pan } from './pan.ts'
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
  warn: [
    1.6,
    (c, o) => {
      for (const t of [0, 0.5, 1]) {
        osc(c, o, 'sawtooth', 220, 330, t, 0.36, 0.3, 0.03)
        osc(c, o, 'square', 110, 165, t, 0.36, 0.18, 0.03)
      }
    }
  ],
  // schade door de map: sissend heet, stroomstoot, klap van metaal
  sear: [
    0.5,
    (c, o) => {
      hiss(c, o, 'highpass', 3200, 1500, 0.8, 0, 0.42, 0.7, 0.01)
      hiss(c, o, 'bandpass', 900, 420, 2, 0, 0.2, 0.5, 0.01)
    }
  ],
  shock: [
    0.35,
    (c, o) => {
      for (let i = 0; i < 7; i++) hiss(c, o, 'bandpass', 2400 + Math.random() * 3600, 1200, 3, i * 0.035 + Math.random() * 0.02, 0.03, 1.1)
      osc(c, o, 'sawtooth', 100, 92, 0, 0.26, 0.4)
    }
  ],
  clang: [
    0.6,
    (c, o) => {
      hiss(c, o, 'lowpass', 1800, 200, 1, 0, 0.12, 1)
      for (const f of [310, 517, 843]) osc(c, o, 'triangle', f, f * 0.97, 0, 0.45, 0.25)
      osc(c, o, 'sine', 90, 45, 0, 0.16, 0.9)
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
type Sfx = { b: AudioBuffer; lfe: number; far: number; per: number; off: number }
type Voice = {
  s: AudioBufferSourceNode
  x: Sfx
  pre: GainNode
  f: BiquadFilterNode | null
  g: (GainNode | undefined)[]
  p?: V3
  /** Vaste richting, voor de luidsprekertest */
  az?: number
  vol: number
  blocked: boolean
  rate: number
  n: number
}
/** Iets dat door de lucht vliegt en zelf geluid maakt */
export type Flyer = { id: number; k: string; p: V3; v: V3; vol: number }
type Out = 'stereo' | 'kop' | '5.1'
const LFE = 5
export class Audio {
  c: BaseAudioContext | null = null
  b: Record<string, Sfx[]> = {}
  /** Vijf luidsprekers in de volgorde van pan.ts, en de subwoofer */
  sp: GainNode[] = []
  mus!: GainNode
  amb!: GainNode
  ear: V3 = [0, 0, 0]
  yaw = 0
  last: Record<string, number> = {}
  /** Is de weg tussen twee punten vrij? Anders klinkt het gedempt */
  clear: (a: V3, b: V3) => boolean = () => true
  out: Out = 'stereo'
  /** Meeste vliegende dingen die tegelijk te horen zijn */
  maxFly = 6
  private voices = new Set<Voice>()
  private flying = new Map<number, Voice>()
  private tail: AudioNode[] = []
  private file: Promise<ArrayBuffer> | null = null
  get live() {
    return this.voices.size
  }
  private get on() {
    return this.c instanceof OfflineAudioContext || this.c?.state === 'running'
  }
  /** Haalt het geluidsbestand alvast op; dat mag ook voor de eerste tik */
  fetch() {
    return (this.file ??= fetch(import.meta.env.BASE_URL + 'a/sfx.bin')
      .then(r => {
        if (!r.ok) throw new Error('sfx.bin ' + r.status)
        return r.arrayBuffer()
      })
      .catch(e => {
        this.file = null
        throw e
      }))
  }
  /** Moet na een tik of toets, anders houdt de browser het geluid tegen */
  async start() {
    const c = this.c
    if (c) {
      if (c instanceof AudioContext && c.state !== 'running') void c.resume()
      return
    }
    const n = new AudioContext({ latencyHint: 'interactive' })
    void n.resume()
    // een ontvanger of koptelefoon die later wordt aangesloten
    navigator.mediaDevices?.addEventListener?.('devicechange', () => this.route())
    await this.init(n)
  }
  async init(c: BaseAudioContext) {
    this.c = c
    this.sp = Array.from({ length: 6 }, () => {
      const g = c.createGain()
      g.channelCount = 1
      g.channelCountMode = 'explicit'
      return g
    })
    this.mus = c.createGain()
    this.amb = c.createGain()
    this.amb.gain.value = 0.5
    for (const m of [this.mus, this.amb]) {
      const back = c.createGain()
      back.gain.value = 0.35
      m.connect(this.sp[0])
      m.connect(this.sp[1])
      m.connect(back)
      back.connect(this.sp[3])
      back.connect(this.sp[4])
    }
    this.route()
    this.volume()
    await this.load(c).catch(e => console.warn('geluid', e))
    for (const [k, [d, g]] of Object.entries(G)) {
      const sr = k === 'music' || k === 'hum' ? 22050 : 32000,
        o = new OfflineAudioContext(1, Math.ceil(d * sr), sr),
        m = o.createGain()
      m.gain.value = 0.5
      m.connect(o.destination)
      g(o, m)
      const b = await o.startRendering()
      this.b[k] = [{ b, lfe: k === 'land' || k === 'pad' ? 0.3 : 0, far: 1, per: 0, off: 0 }]
      if (k === 'hum' || k === 'music') {
        const s = c.createBufferSource()
        s.buffer = b
        s.loop = true
        s.connect(k === 'hum' ? this.amb : this.mus)
        s.start()
      }
    }
  }
  private async load(c: BaseAudioContext) {
    const a = await this.fetch(),
      n = new DataView(a).getUint32(0, true),
      idx = JSON.parse(new TextDecoder().decode(new Uint8Array(a, 4, n))) as Record<string, [number, number, number, number, number]>
    await Promise.all(
      Object.entries(idx).map(async ([k, [at, len, lfe, far, per]]) => {
        const b = await c.decodeAudioData(a.slice(4 + n + at, 4 + n + at + len)),
          d = b.getChannelData(0)
        // mp3 begint met een stukje stilte; dat overslaan, anders komt het schot te laat
        let i = 0
        while (!per && i < d.length && Math.abs(d[i]) < 0.02) i++
        const e = (this.b[k.replace(/\d+$/, '')] ??= [])
        e.push({ b, lfe, far, per, off: Math.max(0, i / b.sampleRate - 0.001) })
      })
    )
    this.file = null
  }
  /** Kan dit toestel nu 5.1 weergeven? */
  get can51() {
    return (this.c?.destination.maxChannelCount ?? 2) >= 6
  }
  /** Sluit de luidsprekers aan op wat het toestel kan */
  route() {
    const c = this.c
    if (!c) return
    const want = settings.speakers
    this.out = want === 'stereo' || want === 'kop' ? want : this.can51 ? '5.1' : 'stereo'
    for (const s of this.sp) s.disconnect()
    for (const t of this.tail) t.disconnect()
    this.tail = []
    const keep = <N extends AudioNode>(n: N) => {
        this.tail.push(n)
        return n
      },
      // begrenzer per paar: de browser kan er maar twee kanalen tegelijk in kwijt. Daarna zacht afronden in plaats van kraken
      limit = (o: AudioNode, l: [number, number][]) => {
        const m = keep(c.createChannelMerger(2)),
          d = keep(c.createDynamicsCompressor()),
          h = keep(c.createGain()),
          w = keep(c.createWaveShaper()),
          curve = new Float32Array(1025)
        d.threshold.value = -12
        d.knee.value = 10
        d.ratio.value = 7
        d.attack.value = 0.004
        d.release.value = 0.14
        h.gain.value = 0.5
        for (let i = 0; i < 1025; i++) {
          const x = (i / 512 - 1) * 2,
            a = Math.abs(x)
          curve[i] = a < 0.6 ? x : Math.sign(x) * (0.6 + 0.38 * Math.tanh((a - 0.6) / 0.38))
        }
        w.curve = curve
        l.forEach(([i], n) => this.sp[i].connect(m, 0, n))
        m.connect(d).connect(h).connect(w)
        if (o instanceof ChannelMergerNode) {
          const s = keep(c.createChannelSplitter(2))
          w.connect(s)
          l.forEach(([, to], n) => s.connect(o, n, to))
        } else w.connect(o)
      },
      dst = c.destination
    try {
      dst.channelCount = this.out === '5.1' ? 6 : Math.min(2, dst.maxChannelCount)
      dst.channelInterpretation = 'speakers'
    } catch {
      if (this.out === '5.1') this.out = 'stereo'
    }
    if (this.out === '5.1') {
      // volgorde van 5.1 in de browser: links, rechts, midden, subwoofer, links achter, rechts achter
      const m = keep(c.createChannelMerger(6)),
        sub = keep(c.createBiquadFilter())
      sub.type = 'lowpass'
      sub.frequency.value = 110
      limit(m, [
        [0, 0],
        [1, 1]
      ])
      limit(m, [
        [3, 4],
        [4, 5]
      ])
      limit(m, [[2, 2]])
      const hold = keep(c.createDynamicsCompressor())
      hold.threshold.value = -12
      hold.ratio.value = 12
      hold.knee.value = 6
      this.sp[LFE].connect(sub).connect(hold).connect(m, 0, 3)
      m.connect(dst)
    } else if (this.out === 'kop') {
      // vijf denkbeeldige luidsprekers om je hoofd; kost evenveel, hoeveel geluiden er ook zijn
      const d = keep(c.createDynamicsCompressor())
      d.threshold.value = -12
      d.ratio.value = 7
      d.attack.value = 0.004
      d.release.value = 0.14
      SPEAKERS.forEach((a, i) => {
        const p = keep(c.createPanner())
        p.panningModel = 'HRTF'
        p.distanceModel = 'linear'
        p.rolloffFactor = 0
        p.positionX.value = Math.sin(a)
        p.positionY.value = 0
        p.positionZ.value = -Math.cos(a)
        this.sp[i].connect(p).connect(d)
      })
      d.connect(dst)
    } else
      limit(dst, [
        [0, 0],
        [1, 1]
      ])
  }
  volume() {
    if (!this.c) return
    for (const s of this.sp) s.gain.value = settings.volume
    this.mus.gain.value = settings.music * 0.55
  }
  /** Sterkte, richting en demping van een geluid op een plek */
  private place(v: Voice, first = false) {
    const c = this.c!,
      t = c.currentTime,
      far = v.x.far
    let az = v.az ?? 0,
      a = v.vol,
      near = 0,
      cut = 20000
    if (v.p) {
      const x = v.p[0] - this.ear[0],
        y = v.p[1] - this.ear[1],
        z = v.p[2] - this.ear[2],
        d = Math.hypot(x, y, z)
      az = Math.atan2(x * Math.cos(this.yaw) - z * Math.sin(this.yaw), -x * Math.sin(this.yaw) - z * Math.cos(this.yaw))
      near = Math.max(0, 1 - Math.hypot(x, z) / 3)
      a *= v.x.per ? Math.max(0, 1 - d / 60) / (1 + Math.pow(d / 5, 1.5)) : Math.min(1, 7 / (5 + d / far)) * Math.max(0, 1 - d / (75 * far))
      if (d > 14) cut = 11000 * Math.exp(-d / (32 * far)) + 600
      if (v.blocked) {
        cut = Math.min(cut, 1300)
        a *= 0.65
      }
      // op twee luidsprekers is achter je alleen te herkennen aan een doffere klank
      if (this.out === 'stereo' && Math.cos(az) < 0) cut = Math.min(cut, 20000 * Math.pow(0.3, -Math.cos(az)))
    }
    const m = pan(az, near, this.out !== 'stereo')
    for (let i = 0; i < 6; i++) {
      const k = i === LFE ? (this.out === '5.1' ? a * v.x.lfe : 0) : a * m[i]
      let g = v.g[i]
      if (!g) {
        if (k < 0.002) continue
        g = v.g[i] = c.createGain()
        g.channelCount = 1
        g.channelCountMode = 'explicit'
        g.gain.value = first ? k : 0
        v.pre.connect(g).connect(this.sp[i])
      }
      if (!first) g.gain.setTargetAtTime(k, t, 0.025)
    }
    if (v.f) {
      if (first) v.f.frequency.value = cut
      else v.f.frequency.setTargetAtTime(cut, t, 0.04)
    }
    return a
  }
  private voice(x: Sfx, vol: number, rate: number, p?: V3, az?: number): Voice {
    const c = this.c!,
      s = c.createBufferSource(),
      pre = c.createGain(),
      f = p ? c.createBiquadFilter() : null,
      v: Voice = { s, x, pre, f, g: [], p, az, vol, blocked: !!p && !this.clear(this.ear, p), rate, n: 0 }
    s.buffer = x.b
    s.playbackRate.value = rate
    if (f) {
      f.type = 'lowpass'
      f.Q.value = 0.3
      s.connect(f).connect(pre)
    } else s.connect(pre)
    s.onended = () => {
      pre.disconnect()
      for (const g of v.g) g?.disconnect()
      this.voices.delete(v)
    }
    return v
  }
  play(k: string, vol = 1, p?: V3, rate = 1, az?: number) {
    const c = this.c,
      l = this.b[k]
    // bij drukte gaan eigen geluiden en ontploffingen voor
    if (!c || !l || !this.on || this.live > (!p || k === 'boom' ? 34 : 24)) return
    const t = c.currentTime,
      x = l[Math.floor(Math.random() * l.length)]
    if (p) {
      const d = Math.hypot(p[0] - this.ear[0], p[1] - this.ear[1], p[2] - this.ear[2])
      if (vol * Math.min(1, 7 / (5 + d / x.far)) * (1 - d / (75 * x.far)) < 0.012) return
    }
    if (t - (this.last[k] ?? -1) < 0.012) return
    this.last[k] = t
    const v = this.voice(x, vol, rate * (0.96 + Math.random() * 0.08), p && [p[0], p[1], p[2]], az)
    if (p || az !== undefined) this.place(v, true)
    else this.own(v)
    this.voices.add(v)
    v.s.start(0, x.off)
  }
  /** Geluid van de speler zelf: breed vooraan, met de galm ook achter */
  private own(v: Voice) {
    const c = this.c!,
      s = c.createChannelSplitter(2),
      wide = v.x.b.numberOfChannels > 1,
      to = (ch: number, i: number, k: number) => {
        const g = (v.g[i] = c.createGain())
        g.gain.value = k * v.vol
        s.connect(g, wide ? ch : 0)
        g.connect(this.sp[i])
      }
    v.pre.connect(s)
    to(0, 0, 0.85)
    to(1, 1, 0.85)
    if (this.out !== 'stereo') {
      to(0, 3, 0.3)
      to(1, 4, 0.3)
    }
    if (this.out === '5.1' && v.x.lfe) to(0, LFE, v.x.lfe)
  }
  /** Elk beeld: alles draait mee met het hoofd, en wat vliegt houdt zijn eigen geluid */
  frame(ear: V3, yaw: number, L: Flyer[]) {
    this.ear = ear
    this.yaw = yaw
    const c = this.c
    if (!c || !this.on) return
    for (const v of this.voices) if (v.p) this.place(v)
    const D = (q: Flyer) => Math.hypot(q.p[0] - ear[0], q.p[1] - ear[1], q.p[2] - ear[2]) / (q.vol + 0.1)
    const near = L.length > this.maxFly ? [...L].sort((a, b) => D(a) - D(b)).slice(0, this.maxFly) : L,
      keep = new Set<number>()
    for (const q of near) {
      const x = this.b[q.k]?.[0]
      if (!x) continue
      const d: V3 = [ear[0] - q.p[0], ear[1] - q.p[1], ear[2] - q.p[2]],
        l = Math.hypot(...d)
      if (l > 60) continue
      let v = this.flying.get(q.id)
      if (v && v.x !== x) {
        this.land(q.id, v)
        v = undefined
      }
      if (!v) {
        v = this.voice(x, q.vol, 0.95 + Math.random() * 0.1, [...q.p])
        v.pre.gain.setValueAtTime(0, c.currentTime)
        v.pre.gain.linearRampToValueAtTime(1, c.currentTime + 0.04)
        v.s.loop = true
        v.s.loopStart = 0.08
        v.s.loopEnd = 0.08 + x.per
        v.s.start(0, 0.08 + Math.random() * x.per)
        this.place(v, true)
        this.flying.set(q.id, v)
      }
      v.p = [...q.p]
      if (++v.n % 6 === 0) v.blocked = !this.clear(ear, q.p)
      // vlakbij verandert de richting zo snel dat de toon zonder deze rem zou springen
      const to = ((d[0] * q.v[0] + d[1] * q.v[1] + d[2] * q.v[2]) / Math.max(l, 1.5)) | 0
      v.s.playbackRate.setTargetAtTime(v.rate * doppler(to), c.currentTime, 0.03)
      this.place(v)
      keep.add(q.id)
    }
    for (const [id, v] of this.flying) if (!keep.has(id)) this.land(id, v)
  }
  private land(id: number, v: Voice) {
    const t = this.c!.currentTime
    v.pre.gain.cancelScheduledValues(t)
    v.pre.gain.setTargetAtTime(0, t, 0.015)
    v.s.stop(t + 0.1)
    this.flying.delete(id)
  }
  /** Een klap uit elke luidspreker, met de klok mee */
  test(say: (t: string) => void) {
    const n = ['Links', 'Midden', 'Rechts', 'Rechts achter', 'Links achter'],
      o = [0, 2, 1, 4, 3]
    n.forEach((t, i) =>
      setTimeout(() => {
        say(t)
        this.play('payload', 0.9, undefined, 1, SPEAKERS[o[i]])
      }, i * 900)
    )
  }
  private speaker?: SpeechSynthesisVoice
  say(t: string) {
    if (!settings.voice || !('speechSynthesis' in window) || settings.volume < 0.02) return
    try {
      if (speechSynthesis.speaking) speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(t)
      u.lang = 'en-US'
      u.pitch = 0.15
      u.rate = 0.92
      u.volume = settings.volume
      const v = (this.speaker ??= speechSynthesis
        .getVoices()
        .find(v => v.lang.startsWith('en') && /male|david|daniel|google uk english male/i.test(v.name)))
      if (v) u.voice = v
      speechSynthesis.speak(u)
    } catch {
      /* geen stem */
    }
  }
  suspend(s: boolean) {
    if (this.c instanceof AudioContext) void (s ? this.c.suspend() : this.c.resume())
  }
}
