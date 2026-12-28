// Botsing met bolle vormen: één sweep-test voor lopen (doos) en schieten (punt)
import type { V3 } from './math.ts'
export type LevelData = {
  name: string
  killY: number
  solids: { k: 'box' | 'ramp'; b: number[]; m: string; dir?: string; clip?: boolean }[]
  crane: { box: number[]; x0: number; x1: number; wait: number; move: number }
  pads: { p: number[]; to: number[]; apex: number }[]
  items: { t: string; p: number[] }[]
  spawns: number[][]
}
export type Brush = { lo: V3; hi: V3; planes: number[]; mat: string }
export type Hit = { t: number; n: V3; brush: Brush | null; inside: boolean }
const CELL = 4,
  EPS = 0.002
function boxBrush(b: number[], mat: string): Brush {
  return {
    lo: [b[0], b[1], b[2]],
    hi: [b[3], b[4], b[5]],
    mat,
    planes: [1, 0, 0, b[3], -1, 0, 0, -b[0], 0, 1, 0, b[4], 0, -1, 0, -b[1], 0, 0, 1, b[5], 0, 0, -1, -b[2]]
  }
}
function rampBrush(b: number[], dir: string, mat: string): Brush {
  const r = boxBrush(b, mat),
    ax = dir[1] === 'x' ? 0 : 2,
    s = dir[0] === '+' ? 1 : -1
  const run = b[ax + 3] - b[ax],
    rise = b[4] - b[1],
    l = Math.hypot(run, rise),
    n = [0, run / l, 0]
  n[ax] = (-s * rise) / l
  const p = [0, b[1], 0]
  p[ax] = s > 0 ? b[ax] : b[ax + 3]
  r.planes.push(n[0], n[1], n[2], n[0] * p[0] + n[1] * p[1] + n[2] * p[2])
  return r
}
export class Collider {
  brushes: Brush[]
  grid = new Map<number, Brush[]>()
  crane: Brush
  data: LevelData
  craneX = 0
  craneV = 0
  constructor(d: LevelData) {
    this.data = d
    this.brushes = d.solids.map(s => (s.k === 'ramp' ? rampBrush(s.b, s.dir!, s.m) : boxBrush(s.b, s.m)))
    for (const b of this.brushes)
      for (let x = Math.floor(b.lo[0] / CELL); x <= Math.floor(b.hi[0] / CELL); x++)
        for (let z = Math.floor(b.lo[2] / CELL); z <= Math.floor(b.hi[2] / CELL); z++) {
          const k = (x + 64) * 128 + z + 64
          let a = this.grid.get(k)
          if (!a) this.grid.set(k, (a = []))
          a.push(b)
        }
    this.crane = boxBrush(d.crane.box, 'yellow')
    this.setTime(0)
  }
  /** De kraan is een functie van de tijd, zodat elke speler hem op dezelfde plek ziet */
  setTime(t: number) {
    const c = this.data.crane,
      P = 2 * (c.wait + c.move),
      u = ((t % P) + P) % P
    const ease = (k: number) => k * k * (3 - 2 * k),
      pos = (q: number) =>
        q < c.wait
          ? 0
          : q < c.wait + c.move
            ? ease((q - c.wait) / c.move)
            : q < 2 * c.wait + c.move
              ? 1
              : 1 - ease((q - 2 * c.wait - c.move) / c.move)
    const x = c.x0 + (c.x1 - c.x0) * pos(u)
    this.craneV = (c.x0 + (c.x1 - c.x0) * pos((u + 1 / 60) % P) - x) * 60
    this.craneX = x
    const b = c.box,
      br = this.crane
    br.lo[0] = b[0] + x
    br.hi[0] = b[3] + x
    br.planes[3] = b[3] + x
    br.planes[7] = -(b[0] + x)
  }
  private stamp = 0
  private seen = new Map<Brush, number>()
  /** Beweeg een doos (halve maten h, middelpunt a) langs d; geeft fractie 0..1 */
  sweep(a: V3, d: V3, h: V3, out: Hit): Hit {
    out.t = 1
    out.n = [0, 0, 0]
    out.brush = null
    out.inside = false
    const st = ++this.stamp,
      seen = this.seen
    const x0 = Math.min(a[0], a[0] + d[0]) - h[0] - EPS,
      x1 = Math.max(a[0], a[0] + d[0]) + h[0] + EPS,
      z0 = Math.min(a[2], a[2] + d[2]) - h[2] - EPS,
      z1 = Math.max(a[2], a[2] + d[2]) + h[2] + EPS
    const cx0 = Math.floor(x0 / CELL),
      cx1 = Math.floor(x1 / CELL),
      cz0 = Math.floor(z0 / CELL),
      cz1 = Math.floor(z1 / CELL)
    if ((cx1 - cx0 + 1) * (cz1 - cz0 + 1) > 24) {
      for (const b of this.brushes) this.clip(b, a, d, h, out)
    } else
      for (let x = cx0; x <= cx1; x++)
        for (let z = cz0; z <= cz1; z++) {
          const L = this.grid.get((x + 64) * 128 + z + 64)
          if (!L) continue
          for (const b of L) {
            if (seen.get(b) === st) continue
            seen.set(b, st)
            this.clip(b, a, d, h, out)
          }
        }
    this.clip(this.crane, a, d, h, out)
    return out
  }
  clip(b: Brush, a: V3, d: V3, h: V3, out: Hit) {
    for (let i = 0; i < 3; i++)
      if (Math.min(a[i], a[i] + d[i]) - h[i] > b.hi[i] + EPS || Math.max(a[i], a[i] + d[i]) + h[i] < b.lo[i] - EPS) return
    let enter = -1,
      leave = 1,
      ni = -1,
      startOut = false
    const P = b.planes
    for (let i = 0; i < P.length; i += 4) {
      const nx = P[i],
        ny = P[i + 1],
        nz = P[i + 2],
        w = P[i + 3] + Math.abs(nx) * h[0] + Math.abs(ny) * h[1] + Math.abs(nz) * h[2]
      const d0 = nx * a[0] + ny * a[1] + nz * a[2] - w,
        dv = nx * d[0] + ny * d[1] + nz * d[2],
        d1 = d0 + dv
      if (d0 > 0) startOut = true
      if (d0 > 0 && d1 >= d0) return
      if (d0 <= 0 && d1 <= 0) continue
      if (dv < 0) {
        const f = (d0 - EPS) / -dv
        if (f > enter) {
          enter = f
          ni = i
        }
      } else if (dv > 0) {
        const f = (d0 + EPS) / -dv
        if (f < leave) leave = f
      }
    }
    if (!startOut) {
      out.t = 0
      out.inside = true
      out.brush = b
      return
    }
    if (ni >= 0 && enter < leave && enter > -1 && enter < out.t) {
      out.t = Math.max(0, enter)
      out.n = [P[ni], P[ni + 1], P[ni + 2]]
      out.brush = b
    }
  }
  private h0: V3 = [0, 0, 0]
  private tmp: Hit = { t: 1, n: [0, 0, 0], brush: null, inside: false }
  ray(a: V3, d: V3, out: Hit = this.tmp) {
    return this.sweep(a, d, this.h0, out)
  }
  clear(a: V3, b: V3) {
    return this.ray(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]).t >= 1
  }
}
export const newHit = (): Hit => ({ t: 1, n: [0, 0, 0], brush: null, inside: false })
