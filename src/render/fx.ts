// Deeltjes, stralen, vlekken en lampen. Beweging gebeurt op de videokaart; de processor schrijft alleen het begin
import * as T from 'three'
import type { V3 } from '../sim/math.ts'
import { BEAM_FS, BEAM_VS, DECAL_FS, DECAL_VS, PART_FS, PART_VS } from './shaders.ts'
/** Lichtkleur per wapen, in volgorde van de wapenlijst */
export const WCOL: V3[] = [
  [0.75, 0.88, 1],
  [1, 0.5, 0.15],
  [1, 0.35, 0.1],
  [0.12, 0.65, 1],
  [1, 0.12, 0.42],
  [1, 0.72, 0.12],
  [0.42, 0.18, 1],
  [0.1, 1, 0.28],
  [1, 0.55, 0.12]
]
const quad = [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0],
  ix = [0, 1, 2, 0, 2, 3]
class Ring {
  n: number
  i = 0
  arr: Float32Array[]
  at: T.InstancedBufferAttribute[]
  mesh: T.Mesh
  dirty = 0
  constructor(n: number, names: string[], mat: T.ShaderMaterial, order: number) {
    this.n = n
    const g = new T.InstancedBufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(quad, 3))
    g.setIndex(ix)
    g.instanceCount = n
    this.arr = names.map(() => new Float32Array(n * 4))
    this.at = names.map((k, j) => {
      const a = new T.InstancedBufferAttribute(this.arr[j], 4)
      a.setUsage(T.DynamicDrawUsage)
      g.setAttribute(k, a)
      return a
    })
    this.mesh = new T.Mesh(g, mat)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = order
    this.mesh.matrixAutoUpdate = false
  }
  put(...v: number[][]) {
    const o = this.i * 4
    v.forEach((q, j) => this.arr[j].set(q, o))
    this.i = (this.i + 1) % this.n
    this.dirty++
  }
  flush() {
    if (this.dirty) {
      // alleen het nieuwe stuk naar de videokaart sturen
      const k = Math.min(this.n, this.dirty),
        b = this.i - k
      for (const a of this.at) {
        if (k < this.n) {
          if (b >= 0) a.addUpdateRange(b * 4, k * 4)
          else {
            a.addUpdateRange(0, this.i * 4)
            a.addUpdateRange((b + this.n) * 4, -b * 4)
          }
        }
        a.needsUpdate = true
      }
      this.dirty = 0
    }
  }
}
export type U = Record<string, { value: unknown }>
export class Fx {
  parts: Ring
  beams: Ring
  decals: Ring
  uni: U
  time = 0
  lights: { p: V3; c: V3; r: number; t: number; life: number }[] = []
  q: number
  blood = 0
  constructor(scene: T.Scene, uni: U, noise: T.Texture, q: number) {
    this.q = q
    this.uni = { uT: { value: 0 }, uR: { value: new T.Vector3() }, uU: { value: new T.Vector3() }, tN: { value: noise }, uExp: uni.uExp }
    const mk = (vs: string, fs: string, o: Partial<T.ShaderMaterialParameters> = {}) =>
      new T.ShaderMaterial({
        glslVersion: T.GLSL3,
        uniforms: this.uni as Record<string, T.IUniform>,
        vertexShader: vs,
        fragmentShader: fs,
        transparent: true,
        depthWrite: false,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.OneMinusSrcAlphaFactor,
        blendSrcAlpha: T.ZeroFactor,
        blendDstAlpha: T.OneFactor,
        side: T.DoubleSide,
        ...o
      })
    this.decals = new Ring(q > 1 ? 160 : q ? 90 : 50, ['aP', 'aN', 'aS'], mk(DECAL_VS, DECAL_FS), 1)
    this.beams = new Ring(128, ['aA', 'aB', 'aC'], mk(BEAM_VS, BEAM_FS), 3)
    this.parts = new Ring(q > 1 ? 1600 : q ? 800 : 450, ['aP', 'aV', 'aC', 'aS'], mk(PART_VS, PART_FS), 4)
    scene.add(this.decals.mesh, this.beams.mesh, this.parts.mesh)
  }
  /** soort 0 gloed, 1 rook, 2 streep, 3 vuur, 4 vaste druppel */
  part(p: V3, v: V3, life: number, c: V3, a: number, s0: number, s1: number, grav: number, kind: number, delay = 0) {
    if (c[0] > c[1] * 12) {
      const l = this.lum(p)
      c = [c[0] * l, c[1] * l, c[2] * l]
    }
    this.parts.put(
      [p[0], p[1], p[2], this.time + delay],
      [v[0], v[1], v[2], life],
      [c[0], c[1], c[2], a],
      [s0, s1, grav, kind + Math.random() * 0.99]
    )
  }
  beam(a: V3, b: V3, life: number, c: V3, w: number) {
    this.beams.put([a[0], a[1], a[2], this.time], [b[0], b[1], b[2], life], [c[0], c[1], c[2], w])
  }
  /** soort 0 bloed, 1 brandplek, 2 kogelgat */
  /** Lichtsterkte op een plek; bloed heeft zelf geen lichtberekening */
  lum: (p: V3) => number = () => 1
  decal(p: V3, n: V3, size: number, kind: number, life: number) {
    this.decals.put(
      [p[0], p[1], p[2], Math.random() * 6.28],
      [n[0], n[1], n[2], (0.8 + Math.random() * 0.4) * (kind ? 1 : this.lum(p))],
      [size, this.time, life, kind]
    )
  }
  light(p: V3, c: V3, r: number, life: number) {
    this.lights.push({ p, c, r, t: 0, life })
    if (this.lights.length > 12) this.lights.shift()
  }
  rnd(k: number): V3 {
    return [(Math.random() - 0.5) * 2 * k, (Math.random() - 0.5) * 2 * k, (Math.random() - 0.5) * 2 * k]
  }
  many(n: number, f: (i: number) => void) {
    n = Math.max(1, Math.round(n * (this.q > 1 ? 1 : this.q ? 0.6 : 0.35)))
    for (let i = 0; i < n; i++) f(i)
  }
  sparks(p: V3, n: V3, c: V3, cnt: number, sp = 7) {
    this.many(cnt, () => {
      const r = this.rnd(sp * 0.7),
        k = sp * (0.3 + Math.random())
      this.part(p, [n[0] * k + r[0], n[1] * k + r[1] + 1, n[2] * k + r[2]], 0.15 + Math.random() * 0.4, c, 6, 0.012, 0.004, 14, 2)
    })
  }
  impact(p: V3, n: V3, w: number) {
    const c = WCOL
    this.sparks(p, n, c[w], w === 3 ? 22 : w === 1 ? 4 : 6)
    if (w === 6 && Math.random() < 0.6) return
    this.part(p, [0, 0, 0], 0.12, c[w], 3, w === 3 ? 0.5 : 0.16, 0.05, 0, 0)
    this.part(
      [p[0] + n[0] * 0.05, p[1] + n[1] * 0.05, p[2] + n[2] * 0.05],
      [n[0] * 0.8, n[1] * 0.8 + 0.3, n[2] * 0.8],
      0.5 + Math.random() * 0.4,
      [0.1, 0.1, 0.1],
      0.35,
      0.06,
      0.32,
      -0.3,
      1
    )
    this.decal(p, n, w === 3 ? 0.3 : 0.1 + Math.random() * 0.05, 2, 9)
  }
  boom(p: V3, n: V3, big: number) {
    this.light([p[0] + n[0] * 0.4, p[1] + n[1] * 0.4 + 0.2, p[2] + n[2] * 0.4], [5 * big, 2.3 * big, 0.7 * big], 11, 0.4)
    this.part(p, [0, 0, 0], 0.1, [1, 0.7, 0.35], 3.2, 0.9 * big, 2.4 * big, 0, 0)
    this.many(16 * big, () => {
      const v = this.rnd(4.2)
      this.part(
        [p[0] + v[0] * 0.05, p[1] + v[1] * 0.05, p[2] + v[2] * 0.05],
        [v[0] + n[0] * 3, v[1] + n[1] * 3 + 1, v[2] + n[2] * 3],
        0.28 + Math.random() * 0.3,
        [1, 0.3, 0.05],
        1.5,
        0.35 * big,
        1.25 * big,
        -2,
        3
      )
    })
    this.many(11 * big, () => {
      const v = this.rnd(2.4),
        g = 0.035 + Math.random() * 0.05
      this.part(
        p,
        [v[0] + n[0] * 2, v[1] + 1.8, v[2] + n[2] * 2],
        1 + Math.random() * 1.2,
        [g, g * 0.92, g * 0.85],
        0.75,
        0.5 * big,
        1.9 * big,
        -0.8,
        1,
        0.05 + Math.random() * 0.1
      )
    })
    this.sparks(p, n, [1, 0.55, 0.18], 38 * big, 15)
    this.many(6, () => {
      const v = this.rnd(7)
      this.part(p, [v[0], Math.abs(v[1]) + 3, v[2]], 0.7 + Math.random() * 0.5, [0.03, 0.028, 0.025], 1, 0.05, 0.04, 18, 4)
    })
  }
  /** Kring van deeltjes die over het vlak met normaal n naar buiten schiet */
  ring(p: V3, c: V3, sp: number, cnt: number, life: number, up = 0) {
    this.many(cnt, i => {
      const a = (i / cnt) * 6.283 * (this.q > 1 ? 1 : 2.9) + Math.random() * 0.2,
        k = sp * (0.9 + Math.random() * 0.2)
      this.part(
        p,
        [Math.cos(a) * k, up + (Math.random() - 0.5) * sp * 0.12, Math.sin(a) * k],
        life * (0.8 + Math.random() * 0.4),
        c,
        3,
        0.022,
        0.05,
        0,
        2
      )
    })
  }
  bleed(p: V3, d: V3, k: number) {
    this.many(9 * k, () => {
      const r = this.rnd(2.4),
        s = 1 + Math.random() * 4
      this.part(
        p,
        [d[0] * s + r[0], d[1] * s + r[1] + 1.2, d[2] * s + r[2]],
        0.35 + Math.random() * 0.4,
        [0.16, 0.006, 0.004],
        0.95,
        0.035,
        0.02,
        14,
        4
      )
    })
    this.many(2.4 * k, () => {
      const r = this.rnd(1)
      this.part(
        p,
        [d[0] * 2 + r[0], d[1] * 2 + r[1], d[2] * 2 + r[2]],
        0.35 + Math.random() * 0.25,
        [0.13, 0.006, 0.004],
        0.7,
        0.08,
        0.42,
        3,
        1
      )
    })
  }
  flush(cam: T.PerspectiveCamera, dt: number, LP: T.Vector4[], LC: T.Vector3[]) {
    this.time += dt
    if (this.time > 3600) this.time = 0
    this.uni.uT.value = this.time
    const e = cam.matrixWorld.elements
    ;(this.uni.uR.value as T.Vector3).set(e[0], e[1], e[2])
    ;(this.uni.uU.value as T.Vector3).set(e[4], e[5], e[6])
    for (const l of this.lights) l.t += dt
    this.lights = this.lights.filter(l => l.t < l.life)
    this.parts.flush()
    this.beams.flush()
    this.decals.flush()
    const c = cam.position,
      s = [...this.lights].sort(
        (a, b) => Math.hypot(a.p[0] - c.x, a.p[1] - c.y, a.p[2] - c.z) - a.r - Math.hypot(b.p[0] - c.x, b.p[1] - c.y, b.p[2] - c.z) + b.r
      )
    for (let i = 0; i < LP.length; i++) {
      const l = s[i]
      if (l) {
        const k = l.life > 5 ? 1 : 1 - l.t / l.life
        LP[i].set(l.p[0], l.p[1], l.p[2], 1 / (l.r * l.r))
        LC[i].set(l.c[0] * k, l.c[1] * k, l.c[2] * k)
      } else {
        LP[i].set(0, -99, 0, 1)
        LC[i].set(0, 0, 0)
      }
    }
  }
}
