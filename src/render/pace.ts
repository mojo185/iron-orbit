// Beeldritme: elk beeld even lang laten staan voelt vloeiender dan af en toe een beeld extra.
// Zelfde idee als Android Frame Pacing (Swappy): kies een vaste deler van de schermfrequentie en houd die vast.
// De rekenresolutie verandert alleen als dat echt nodig is, in vaste stappen en met steeds langere bedenktijd.
const HZ = [30, 48, 50, 60, 72, 75, 90, 96, 100, 120, 144, 165, 180, 240]
/** Vaste stappen; elke stap scheelt ongeveer 15% rekenwerk */
export const STEPS = [1, 0.92, 0.85, 0.78, 0.71, 0.65, 0.59, 0.54]
const pct = (a: number[], q: number) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * q)] : 0)
export type PaceOpts = {
  /** Hoogste beeldsnelheid; op een telefoon 60 vast in plaats van wisselend 70, dat scheelt ook warmte */
  max: number
  onScale(s: number): void
}
export class Pacer {
  o: PaceOpts
  /** Tijd tussen twee schermverversingen in ms */
  R = 1000 / 60
  /** Teken elke n-de verversing */
  n = 1
  level = 0
  private raf: number[] = []
  private slower = 0
  private lastRaf = 0
  private lastDraw = 0
  private drift = 0
  private late = 0
  private count = 0
  private cpu: number[] = []
  private gpu: number[] = []
  private bad = 0
  private good = 0
  private now = 0
  private upAt = -1e9
  private upWait = 8000
  private nextUp = 0
  private fastWait = 20000
  private nextFast = 0
  private extra = 0
  private quiet = 0
  /** Tussentijden van getekende beelden, voor de teller */
  hist: number[] = []
  constructor(o: PaceOpts) {
    this.o = o
  }
  get scale() {
    return STEPS[this.level]
  }
  /** Nieuw begin na laden, een menu of een verborgen tabblad: tel de oude tijden niet mee */
  reset(t: number) {
    this.lastRaf = this.lastDraw = t
    this.drift = 0
    this.window()
    this.quiet = 20
  }
  private window() {
    this.late = this.count = 0
    this.cpu = []
    this.gpu = []
  }
  /** Alleen de schermfrequentie meten, tijdens het laden als er nog niets te tekenen is */
  vsync(t: number) {
    const d = t - this.lastRaf
    this.lastRaf = t
    if (d > 0 && d < 100) {
      this.raf.push(d)
      if (this.raf.length >= 40) this.refresh()
    }
  }
  /** Bij elke schermverversing. Geeft de tijdstap in seconden, of 0 als dit beeld wordt overgeslagen */
  tick(t: number): number {
    this.vsync(t)
    const raw = t - this.lastDraw
    if (raw < (this.n - 0.5) * this.R) return 0
    this.lastDraw = t
    this.now = t
    if (raw > 250) {
      this.reset(t)
      return 0.1
    }
    this.hist.push(raw)
    if (this.hist.length > 240) this.hist.shift()
    const m = Math.max(1, Math.round(raw / this.R))
    if (this.quiet > 0) this.quiet--
    else {
      this.count++
      if (m > this.n) this.late++
      if (this.count >= 60) this.decide()
    }
    // tijdstap vastzetten op hele verversingen; het kleine verschil met de klok wordt langzaam ingehaald
    let dt = raw
    if (Math.abs(raw - m * this.R) < this.R * 0.3) {
      dt = m * this.R
      this.drift += raw - dt
      const k = this.drift * 0.1
      dt += k
      this.drift -= k
    } else this.drift = 0
    return Math.min(0.1, dt / 1000)
  }
  /** Rekentijd van het beeld dat net is getekend; gpu alleen als het toestel die kan meten */
  cost(cpu: number) {
    this.cpu.push(cpu)
  }
  costGpu(ms: number) {
    if (ms > 0.2 && ms < 200) this.gpu.push(ms)
  }
  private refresh() {
    let r = pct(this.raf, 0.1)
    this.raf = []
    const fits = (hz: number) => {
      const k = (r * hz) / 1000
      return Math.abs(k - Math.round(k)) < 0.05
    }
    if (r > 21.5) {
      // zo traag is geen scherm: het toestel is druk en slaat verversingen over
      if (fits(1000 / this.R)) return
      const hz = [60, 90, 120, 144, 72, 75].find(fits)
      if (!hz) return
      r = 1000 / hz
    } else {
      const hz = 1000 / r,
        near = HZ.reduce((a, b) => (Math.abs(b - hz) < Math.abs(a - hz) ? b : a))
      if (Math.abs(near - hz) < near * 0.06) r = 1000 / near
    }
    // sneller scherm meteen geloven; trager pas na herhaling, en een veelvoud nooit: dat past al in het ritme
    if (r > this.R * 1.08) {
      const k = r / this.R
      if (Math.abs(k - Math.round(k)) < 0.05 || ++this.slower < 6) return
    }
    this.slower = 0
    if (Math.abs(r - this.R) > 0.05) {
      this.R = r
      this.extra = 0
      this.window()
    }
    this.n = this.base() + this.extra
  }
  private base() {
    // 90 Hz kan niet netjes naar 60; dan liever 90 proberen dan 45
    const hz = 1000 / this.R
    if (hz > 80 && hz < 100) return 1
    return Math.max(1, Math.ceil(hz / (this.o.max * 1.04)))
  }
  private setLevel(l: number) {
    l = Math.max(0, Math.min(STEPS.length - 1, l))
    if (l === this.level) return
    this.level = l
    this.quiet = 8
    this.o.onScale(STEPS[l])
  }
  private decide() {
    const L = this.late / this.count,
      B = this.n * this.R,
      cpu = pct(this.cpu, 0.75),
      gpu = this.gpu.length > 15 ? pct(this.gpu, 0.75) : 0,
      t = this.now
    this.window()
    if (L > 0.1) {
      this.good = 0
      this.bad++
      // verhoging die niet standhield: terug, en de volgende poging later
      if (t - this.upAt < 6000) {
        this.upWait = Math.min(240000, this.upWait * 2.5)
        this.upAt = -1e9
      }
      this.nextUp = t + this.upWait
      const cpuBound = cpu > B * 0.7 && gpu < B * 0.8,
        // onder deze stap gaat het beeld zichtbaar achteruit; dan liever een rustiger ritme, zolang dat snel genoeg blijft
        floor = 1000 / ((this.n + 1) * this.R) >= 40 ? 4 : STEPS.length - 1
      if (!cpuBound && this.level < floor) {
        this.setLevel(this.level + (gpu > B * 1.4 || L > 0.6 ? 2 : 1))
        this.bad = 0
      } else if (this.bad >= 3 && 1000 / ((this.n + 1) * this.R) >= 29) {
        this.extra++
        this.n++
        this.bad = 0
        this.nextFast = t + this.fastWait
        this.fastWait = Math.min(300000, this.fastWait * 2.5)
        this.setLevel(Math.max(0, this.level - 3))
      }
      return
    }
    this.bad = 0
    if (L > 0.02) {
      this.good = 0
      return
    }
    this.good++
    if (this.good < 4) return
    if (this.level > 0 && t > this.nextUp && !(gpu > B * 0.72)) {
      this.good = 0
      this.upAt = t
      this.nextUp = t + this.upWait
      this.setLevel(this.level - 1)
    } else if (this.extra > 0 && t > this.nextFast && cpu < (B * this.n) / (this.n + 1) / 2) {
      this.good = 0
      this.extra--
      this.n--
      this.nextFast = t + this.fastWait
    }
  }
  /** Eerlijke teller: beelden per seconde over de laatste tijd en het traagste beeld daarin */
  stats() {
    const h = this.hist,
      s = h.reduce((a, b) => a + b, 0)
    return { fps: s ? (1000 * h.length) / s : 0, slow: pct(h, 0.99), hz: 1000 / this.R }
  }
}
/** Tijdmeting op de videokaart, waar de browser dat toelaat */
export class GpuTimer {
  private gl: WebGL2RenderingContext
  private x: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null
  private free: WebGLQuery[] = []
  private busy: WebGLQuery[] = []
  private on = false
  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl
    this.x = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  }
  begin() {
    if (!this.x || this.busy.length > 3) return
    const q = this.free.pop() ?? this.gl.createQuery()
    if (!q) return
    this.gl.beginQuery(this.x.TIME_ELAPSED_EXT, q)
    this.busy.push(q)
    this.on = true
  }
  end() {
    if (this.on) this.gl.endQuery(this.x!.TIME_ELAPSED_EXT)
    this.on = false
  }
  /** Geeft een klaar resultaat in ms, zonder erop te wachten */
  read(): number {
    const g = this.gl,
      q = this.busy[0]
    if (!q || !g.getQueryParameter(q, g.QUERY_RESULT_AVAILABLE)) return 0
    this.busy.shift()
    this.free.push(q)
    return g.getParameter(this.x!.GPU_DISJOINT_EXT) ? 0 : (g.getQueryParameter(q, g.QUERY_RESULT) as number) / 1e6
  }
}
