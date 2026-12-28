// Personages: houding wordt elk beeld berekend (geen animatiebestanden) met tweebots-IK voor armen en benen
import * as T from 'three'
import type { Model, Rig } from './assets.ts'
import { type Part, PARTS } from '../sim/world.ts'
const V = T.Vector3,
  Q = T.Quaternion
type Vec = T.Vector3
// greep en voorhand per wapen (uit de ontwerpen), in wapenruimte: x vooruit, y omhoog, z rechts
export const HOLD = [
  [
    [-0.107, -0.07],
    [0.185, -0.07]
  ],
  [
    [-0.155, -0.075],
    [0.3, -0.062]
  ],
  [
    [-0.045, -0.125],
    [0.192, -0.125]
  ],
  [
    [-0.165, -0.07],
    [0.235, -0.068]
  ],
  [
    [-0.085, -0.078],
    [0.27, -0.075]
  ],
  [
    [-0.111, -0.096],
    [0.222, -0.08]
  ],
  [
    [-0.085, -0.078],
    [0.178, -0.1]
  ],
  [
    [-0.085, -0.083],
    [0.206, -0.095]
  ],
  [
    [-0.24, -0.114],
    [-0.004, -0.1]
  ]
]
const _m = new T.Matrix4(),
  _a = new V(),
  _b = new V(),
  _c = new V(),
  _d = new V(),
  _q = new Q()
/** Draaiing die richting a met hulprichting b legt op c met hulprichting d */
function orient(out: T.Quaternion, a: Vec, b: Vec, c: Vec, d: Vec) {
  const x = _a.copy(a).normalize(),
    y = _b.copy(b).addScaledVector(x, -b.dot(x)).normalize(),
    z = _c.crossVectors(x, y),
    m0 = _m.makeBasis(x, y, z),
    q0 = _q.setFromRotationMatrix(m0).invert()
  const X = _a.copy(c).normalize(),
    Y = _b.copy(d).addScaledVector(X, -d.dot(X)).normalize(),
    Z = _c.crossVectors(X, Y)
  out.setFromRotationMatrix(_m.makeBasis(X, Y, Z)).multiply(q0)
  return out
}
const BI = { pelvis: 0, spine: 1, chest: 2, head: 3 } as const,
  SIDE = { L: 4, R: 11 },
  LIMB = { clav: 0, uparm: 1, loarm: 2, hand: 3, thigh: 4, shin: 5, foot: 6 }
export type PoseIn = {
  fwd: number
  right: number
  vy: number
  ground: boolean
  pitch: number
  wep: number
  dt: number
  recoil: number
  land: number
}
export class Poser {
  rig: Rig
  H: Vec[]
  R: T.Quaternion[]
  P: Vec[]
  M: T.Matrix4[]
  phase = 0
  hip = 0
  air = 0
  gun = new T.Matrix4()
  lean = 0
  leanF = 0
  spd = 0
  aimP = 0
  wide: number
  constructor(rig: Rig) {
    this.rig = rig
    this.H = rig.heads.map(h => new V(h[0], h[1], h[2]))
    this.R = this.H.map(() => new Q())
    this.P = this.H.map(h => h.clone())
    this.M = this.H.map(() => new T.Matrix4())
    this.wide = Math.abs(this.H[SIDE.L + 6].x)
  }
  set(i: number, par: number, r?: T.Quaternion) {
    this.P[i].copy(this.H[i]).sub(this.H[par]).applyQuaternion(this.R[par]).add(this.P[par])
    if (r) this.R[i].copy(r)
  }
  done() {
    for (let i = 0; i < 18; i++) {
      const h = this.H[i]
      this.M[i].makeRotationFromQuaternion(this.R[i])
      _a.copy(h).applyQuaternion(this.R[i])
      this.M[i].setPosition(this.P[i].x - _a.x, this.P[i].y - _a.y, this.P[i].z - _a.z)
    }
  }
  private k = new V()
  private n = new V()
  private t = new V()
  /** Bovenste bot i, onderste bot j, eind e naar doel; pole = waar knie of elleboog heen wijst */
  ik(i: number, j: number, e: number, target: Vec, pole: Vec, restPole: Vec) {
    const l1 = this.H[j].distanceTo(this.H[i]),
      l2 = this.H[e].distanceTo(this.H[j]),
      a = this.P[i],
      d = this.t.copy(target).sub(a),
      L = Math.min(Math.max(d.length(), 0.12), (l1 + l2) * 0.996)
    d.normalize()
    const kk = (l1 * l1 - l2 * l2 + L * L) / (2 * L),
      hh = Math.sqrt(Math.max(0, l1 * l1 - kk * kk))
    const n = this.n.copy(pole).addScaledVector(d, -pole.dot(d)).normalize()
    this.k.copy(a).addScaledVector(d, kk).addScaledVector(n, hh)
    const end = _d.copy(a).addScaledVector(d, L)
    const u0 = new V().copy(this.H[j]).sub(this.H[i]),
      u1 = new V().copy(this.k).sub(a),
      w0 = new V().copy(this.H[e]).sub(this.H[j]),
      w1 = end.clone().sub(this.k)
    orient(this.R[i], u0, restPole, u1, n)
    this.P[j].copy(this.k)
    orient(this.R[j], w0, restPole, w1, n)
    this.P[e].copy(end)
  }
  arms(O: Vec, d: Vec, u: Vec, wep: number) {
    const s = new V().crossVectors(d, u),
      [[gx, gy], [fx, fy]] = HOLD[wep],
      back = new V(0, 0, -1),
      up0 = new V(0, 0, 1)
    this.gun.makeBasis(d, u, s).setPosition(O)
    for (const sd of ['R', 'L'] as const) {
      const b = SIDE[sd],
        r = sd === 'R',
        dh = new V()
          .copy(d)
          .multiplyScalar(r ? 0.88 : 0.8)
          .addScaledVector(u, r ? -0.42 : 0.1)
          .addScaledVector(s, r ? -0.1 : 0.55)
          .normalize()
      const w = new V()
        .copy(O)
        .addScaledVector(d, r ? gx : fx)
        .addScaledVector(u, r ? gy : fy)
        .addScaledVector(dh, r ? -0.085 : -0.08)
        .addScaledVector(s, r ? 0.022 : -0.028)
      const pole = new V()
        .copy(s)
        .multiplyScalar(r ? 0.9 : -0.8)
        .addScaledVector(u, -0.95)
        .addScaledVector(d, r ? -0.5 : -0.1)
      this.ik(b + 1, b + 2, b + 3, w, pole, back)
      const t = this.rig.handTip[sd],
        d0 = new V(t[0], t[1], t[2]).sub(this.H[b + 3])
      orient(this.R[b + 3], d0, up0, dh, r ? u : new V().copy(u).multiplyScalar(0.9).addScaledVector(d, 0.3))
    }
  }
  pose(p: PoseIn) {
    const dt = Math.min(p.dt, 0.05),
      sp = Math.hypot(p.fwd, p.right),
      sm = (a: number, b: number, k: number) => a + (b - a) * (1 - Math.exp(-k * dt))
    this.spd = sm(this.spd, sp, 12)
    const s = Math.min(this.spd, 13),
      rev = p.fwd < -0.1 * sp ? -1 : 1
    let hy = sp > 0.6 ? Math.atan2(-p.right * rev, Math.abs(p.fwd)) : 0
    hy = Math.max(-1.05, Math.min(1.05, hy))
    this.hip = sm(this.hip, hy, 9)
    this.air = sm(this.air, p.ground ? 0 : 1, 14)
    this.phase += ((s * dt) / 3.3) * 6.283 * rev
    this.lean = sm(this.lean, p.right * 0.012, 8)
    this.leanF = sm(this.leanF, p.fwd * 0.016, 8)
    this.aimP = sm(this.aimP, p.pitch, 25)
    const g = 1 - this.air,
      run = Math.min(1, s / 7),
      R = this.R,
      H = this.H,
      bob = Math.abs(Math.sin(this.phase)) * 0.05 * run * g
    const ry = (a: number) => new Q().setFromAxisAngle(new V(0, 1, 0), a),
      rx = (a: number) => new Q().setFromAxisAngle(new V(1, 0, 0), a),
      rz = (a: number) => new Q().setFromAxisAngle(new V(0, 0, 1), a)
    this.P[0].set(0, H[0].y - 0.05 - run * 0.045 + bob - p.land * 0.22 - this.air * 0.02, -0.02 * run)
    R[0]
      .copy(ry(this.hip * 0.75 + Math.sin(this.phase) * 0.1 * run * g))
      .multiply(rx(this.leanF * 0.5))
      .premultiply(rz(this.lean))
    const up = ry(-0.12)
      .multiply(rx(this.leanF * 0.8 - this.aimP * 0.3))
      .premultiply(rz(this.lean * 0.6))
    this.set(1, 0)
    R[1].copy(R[0]).slerp(up, 0.5)
    this.set(2, 1)
    R[2].copy(up).premultiply(ry(Math.sin(this.phase) * -0.05 * run))
    this.set(3, 2)
    R[3].copy(rx(-this.aimP * 0.75))
    for (const sd of ['L', 'R'] as const) {
      const b = SIDE[sd],
        q = sd === 'L' ? 1 : -1
      this.set(b, 2, R[2])
      this.set(b + 1, b)
      this.set(b + 4, 0)
      const ph = this.phase + (q > 0 ? 0 : Math.PI),
        A = Math.min(0.58, s * 0.062),
        cs = Math.cos(ph),
        sn = Math.sin(ph),
        lift = Math.max(0, sn) * (0.1 + 0.24 * run) * Math.min(1, s / 1.5),
        hy2 = this.hip,
        x0 = q * (this.wide * (1 - 0.35 * run) + 0.035),
        z0 = q * 0.1 * (1 - run)
      const fz = -cs * A,
        tg = new V(x0 * Math.cos(hy2) + (fz + z0) * Math.sin(hy2), H[b + 6].y + lift, (fz + z0) * Math.cos(hy2) - x0 * Math.sin(hy2))
      if (this.air > 0.01) {
        const rise = Math.max(-1, Math.min(1, p.vy / 9)),
          aa = new V(x0 * 1.1, 0.34 + (q > 0 ? 0.16 : -0.06) + rise * 0.06, q > 0 ? 0.24 : -0.34).applyAxisAngle(new V(0, 1, 0), hy2)
        tg.lerp(aa, this.air)
      }
      this.ik(b + 4, b + 5, b + 6, tg, new V(Math.sin(hy2) + q * 0.12, 0.12, Math.cos(hy2)), new V(0, 0, 1))
      const fp = (sn > 0 ? sn * (cs > 0 ? 1.0 : 0.15) - Math.max(0, -cs) * 0.3 : 0) * run * g + this.air * (q > 0 ? 0.3 : 0.9)
      R[b + 6].copy(ry(hy2 + q * 0.14)).multiply(rx(fp))
    }
    // wapen voor de borst, meedraaiend met de kijkhoogte rond de schouders
    const c = Math.cos(this.aimP),
      sn = Math.sin(this.aimP),
      d = new V(0, sn, c),
      u = new V(0, c, -sn),
      sh = this.P[2],
      py = sh.y + 0.12,
      dz = 0.4 - p.recoil * 0.09,
      dy = [-0.2, -0.22, -0.26, -0.18, -0.21, -0.22, -0.21, -0.22, -0.24][p.wep]
    this.arms(new V(-0.095, py + dy * c + dz * sn, sh.z + dz * c - dy * sn).addScaledVector(d, p.wep === 8 ? 0.14 : 0), d, u, p.wep)
    this.done()
  }
}
export function limbBones(p: Part): number[] {
  return p === 'head'
    ? [3]
    : p === 'torso'
      ? [0, 1, 2, 4, 11]
      : p === 'armL'
        ? [5, 6, 7]
        : p === 'armR'
          ? [12, 13, 14]
          : p === 'legL'
            ? [8, 9, 10]
            : [15, 16, 17]
}
export const PIECES: { b: number[]; part: Part }[] = [
  { b: [3], part: 'head' },
  { b: [1, 2, 4, 11], part: 'torso' },
  { b: [0], part: 'torso' },
  { b: [5], part: 'armL' },
  { b: [6, 7], part: 'armL' },
  { b: [12], part: 'armR' },
  { b: [13, 14], part: 'armR' },
  { b: [8], part: 'legL' },
  { b: [9, 10], part: 'legL' },
  { b: [15], part: 'legR' },
  { b: [16, 17], part: 'legR' }
]
/** Losse delen delen de punten en texturen van het hele model; alleen de lijst met driehoeken verschilt */
export function subGeo(g: T.BufferGeometry, bones: number[]) {
  const ix = g.index!.array,
    J = g.attributes.skinIndex.array,
    W = g.attributes.skinWeight.array,
    P = g.attributes.position.array,
    ok = new Set(bones),
    out: number[] = [],
    dom = (i: number) => {
      let b = 0,
        w = -1
      for (let k = 0; k < 4; k++)
        if (W[i * 4 + k] > w) {
          w = W[i * 4 + k]
          b = J[i * 4 + k]
        }
      return b
    }
  const lo = new V(1e9, 1e9, 1e9),
    hi = new V(-1e9, -1e9, -1e9)
  for (let i = 0; i < ix.length; i += 3) {
    let n = 0
    for (let k = 0; k < 3; k++) if (ok.has(dom(ix[i + k]))) n++
    if (n >= 2)
      for (let k = 0; k < 3; k++) {
        const j = ix[i + k]
        out.push(j)
        lo.min(_a.fromArray(P as unknown as number[], j * 3))
        hi.max(_a)
      }
  }
  const o = new T.BufferGeometry()
  for (const k of Object.keys(g.attributes)) o.setAttribute(k, g.attributes[k])
  o.setIndex(out)
  const c = lo.clone().add(hi).multiplyScalar(0.5)
  o.boundingSphere = new T.Sphere(c, hi.distanceTo(lo) / 2)
  return { geo: o, center: c, size: hi.sub(lo) }
}
export type PilotKit = {
  model: Model
  pieces: ReturnType<typeof subGeo>[]
  limbs: Record<Part, ReturnType<typeof subGeo>>
  arms: T.BufferGeometry
}
/** Buigt de vingers van het model om een greep heen: eerst bij de knokkel, dan bij het middelste kootje */
function curl(m: Model) {
  const g = m.geo,
    P = g.attributes.position as T.BufferAttribute,
    N = g.attributes.normal as T.BufferAttribute,
    J = g.attributes.skinIndex.array,
    W = g.attributes.skinWeight.array,
    r = m.rig!
  for (const [sd, b, s] of [
    ['L', 7, 1],
    ['R', 14, -1]
  ] as const) {
    const h = new V(...(r.heads[b] as [number, number, number])),
      tip = new V(...(r.handTip[sd] as [number, number, number])),
      d = tip.sub(h).normalize(),
      palm = new V(-s, -0.15, 0).addScaledVector(d, s * d.x + 0.15 * d.y).normalize(),
      ax = new V().crossVectors(d, palm).normalize(),
      hinges = [
        [0.085, 1.0],
        [0.125, 1.15]
      ].map(([t, a]) => ({ t, a })),
      own = (i: number) => {
        for (let k = 0; k < 4; k++) if (J[i * 4 + k] === b && W[i * 4 + k] > W[i * 4] * 0.5) return true
        return false
      }
    let far = 0
    const v = new V(),
      n = new V()
    for (let i = 0; i < P.count; i++) if (own(i)) far = Math.max(far, v.fromBufferAttribute(P, i).sub(h).dot(d))
    const k = far / 0.2
    for (let i = 0; i < P.count; i++) {
      if (!own(i)) continue
      v.fromBufferAttribute(P, i).sub(h)
      n.fromBufferAttribute(N, i)
      const t0 = v.dot(d)
      const fold = (t: number, a: number) => {
          const w = Math.max(0, Math.min(1, (t0 - t * k) / (0.022 * k)))
          if (w <= 0) return
          const c = d
            .clone()
            .multiplyScalar(t * k)
            .add(off)
          v.sub(c)
            .applyAxisAngle(ax, a * w)
            .add(c)
          n.applyAxisAngle(ax, a * w)
        },
        off = new V()
      // de verste vouw eerst, dan draait die vanzelf mee met de knokkel
      for (const q of [...hinges].reverse()) fold(q.t, q.a)
      v.add(h)
      P.setXYZ(i, v.x, v.y, v.z)
      n.normalize()
      N.setXYZ(i, n.x, n.y, n.z)
    }
  }
}
export function makeKit(m: Model): PilotKit {
  curl(m)
  return {
    model: m,
    pieces: PIECES.map(p => subGeo(m.geo, p.b)),
    limbs: Object.fromEntries(PARTS.map(p => [p, subGeo(m.geo, limbBones(p))])) as PilotKit['limbs'],
    arms: subGeo(m.geo, [6, 7, 13, 14]).geo
  }
}
