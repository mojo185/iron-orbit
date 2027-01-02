// Beweging: zuivere functie van toestand + invoer, dus bruikbaar op de host, bij bots en voor voorspelling bij de speler
import R from './rules.json' with { type: 'json' }
import { type V3, clamp } from './math.ts'
import { Collider, newHit } from './collide.ts'
export const BTN = { jump: 1, dodge: 2, fire: 4, alt: 8 }
export type Cmd = { seq: number; mx: number; mz: number; yaw: number; pitch: number; btn: number; wep: number }
export type Body = {
  pos: V3
  vel: V3
  ground: boolean
  coyote: number
  dodge: number
  jumpHeld: boolean
  dodgeHeld: boolean
  hopT: number
  padT: number
  onCrane: boolean
  altHeld: boolean
  /** Tether: trekt de speler naar dit punt zolang hookT > 0; negatief is wachttijd */
  hook: V3
  hookT: number
}
export const newBody = (): Body => ({
  pos: [0, 0, 0],
  vel: [0, 0, 0],
  ground: false,
  coyote: 0,
  dodge: 0,
  jumpHeld: false,
  dodgeHeld: false,
  hopT: 1,
  padT: 0,
  onCrane: false,
  altHeld: false,
  hook: [0, 0, 0],
  hookT: 0
})
const M = R.move,
  K = R.hook,
  P = R.player,
  H: V3 = [P.halfWidth, P.height / 2, P.halfWidth]
const h1 = newHit(),
  h2 = newHit(),
  h3 = newHit()
export type MoveEv = { jump?: boolean; land?: number; dodge?: boolean; pad?: number; hook?: V3; unhook?: boolean; crush?: boolean }
/** pos is het punt tussen de voeten */
export function move(b: Body, c: Cmd, col: Collider, dt: number, hooks = false, speedMul = 1): MoveEv {
  const ev: MoveEv = {},
    v = b.vel
  if (b.onCrane) {
    const d = col.craneV * dt,
      a = col.craneUp ? 1 : 0
    // bij een lift omhoog telt de lift zelf niet mee als hindernis
    const h = col.sweep([b.pos[0], b.pos[1] + H[1] + (a ? 0.05 + Math.max(0, d) : 0.02), b.pos[2]], a ? [0, d, 0] : [d, 0, 0], H, h1)
    b.pos[a] += a && d > 0 ? d * h.t + 0.004 : d * h.t
  }
  if (col.craneUp && col.craneV < 0 && b.ground && !b.onCrane) {
    // staat iemand onder een zakkende lift, dan komt die er bovenop in plaats van erin
    const { lo, hi } = col.crane,
      p = b.pos
    if (
      Math.abs(p[0] - (lo[0] + hi[0]) / 2) < (hi[0] - lo[0]) / 2 + H[0] &&
      Math.abs(p[2] - (lo[2] + hi[2]) / 2) < (hi[2] - lo[2]) / 2 + H[2] &&
      p[1] < lo[1] &&
      p[1] + P.height > lo[1]
    ) {
      p[1] = hi[1] + 0.004
      ev.crush = true
    }
  }
  b.dodge = Math.max(0, b.dodge - dt)
  b.coyote = Math.max(0, b.coyote - dt)
  b.padT = Math.max(0, b.padT - dt)
  let mx = c.mx,
    mz = c.mz
  const ml = Math.hypot(mx, mz)
  if (ml > 1) {
    mx /= ml
    mz /= ml
  }
  const s = Math.sin(c.yaw),
    k = Math.cos(c.yaw),
    wx = mx * k + mz * s,
    wz = -mx * s + mz * k,
    wl = Math.hypot(wx, wz)
  const max = M.speed * speedMul,
    jump = (c.btn & BTN.jump) !== 0,
    dodge = (c.btn & BTN.dodge) !== 0
  if (b.ground) b.hopT += dt
  if (jump && (b.ground || b.coyote > 0) && (!b.jumpHeld || b.ground)) {
    // doorspringen: direct na de landing weer springen houdt en verhoogt de snelheid
    if (b.hopT < 0.12 && wl > 0.4) {
      const sp = Math.hypot(v[0], v[2]),
        n = Math.min(Math.max(sp * M.hopGain, sp), Math.max(sp, M.maxHop * speedMul))
      if (sp > max * 0.8) {
        v[0] *= n / sp
        v[2] *= n / sp
      }
    }
    v[1] = M.jump
    b.ground = false
    b.coyote = 0
    ev.jump = true
  }
  b.jumpHeld = jump
  if (dodge && !b.dodgeHeld && b.dodge <= 0) {
    let dx = wx,
      dz = wz
    if (wl < 0.2) {
      dx = s
      dz = k
    }
    const l = Math.hypot(dx, dz)
    const sp = Math.max(M.dodgeSpeed * speedMul, Math.hypot(v[0], v[2]))
    v[0] = (dx / l) * sp
    v[2] = (dz / l) * sp
    v[1] = Math.max(v[1], M.dodgeUp)
    b.ground = false
    b.coyote = 0
    b.dodge = M.dodgeCooldown
    ev.dodge = true
  }
  b.dodgeHeld = dodge
  if (b.ground) {
    const sp = Math.hypot(v[0], v[2])
    if (sp > 0) {
      const f = Math.max(0, sp - Math.max(sp, M.stopSpeed) * M.friction * dt) / sp
      v[0] *= f
      v[2] *= f
    }
    accel(v, wx, wz, wl * max, M.accel, dt)
  } else {
    accel(v, wx, wz, wl * max, M.airAccel, dt)
    // bijsturen in de lucht zonder snelheid te winnen
    const sp = Math.hypot(v[0], v[2])
    if (wl > 0.1 && sp > 1) {
      const d = (v[0] * wx + v[2] * wz) / (sp * wl)
      if (d > 0) {
        const g = M.airControl * d * d * dt
        const nx = v[0] / sp + (wx / wl) * g,
          nz = v[2] / sp + (wz / wl) * g,
          l = Math.hypot(nx, nz)
        v[0] = (nx / l) * sp
        v[2] = (nz / l) * sp
      }
    }
    v[1] -= col.g * dt
  }
  for (const w of col.data.winds ?? []) {
    const q = w.b,
      p = b.pos
    if (p[0] < q[0] || p[0] > q[3] || p[1] < q[1] - 0.3 || p[1] > q[4] || p[2] < q[2] || p[2] > q[5]) continue
    v[1] += (w.v - v[1]) * Math.min(1, dt * 4) + col.g * dt
    b.ground = false
    b.coyote = 0
    if (v[1] < 1.6) v[1] = 1.6
  }
  // enterhaak: richting het punt versnellen, met wat eigen sturing; loslaten houdt de snelheid
  const alt = (c.btn & BTN.alt) !== 0
  if (b.hookT > 0) {
    const d: V3 = [b.hook[0] - b.pos[0], b.hook[1] - b.pos[1] - 1.1, b.hook[2] - b.pos[2]],
      l = Math.hypot(d[0], d[1], d[2])
    b.hookT -= dt
    if (!hooks || !alt || l < 1.3 || b.hookT <= 0) {
      b.hookT = -K.cooldown
      ev.unhook = true
    } else {
      const a = K.accel * dt
      for (let i = 0; i < 3; i++) {
        const want = (d[i] / l) * K.speed + (i === 0 ? wx : i === 2 ? wz : 0) * 4
        v[i] += clamp(want - v[i], -a, a)
      }
      v[1] += col.g * dt * (b.ground ? 0 : 1)
      if (d[1] > 0.5) b.ground = false
    }
  } else {
    b.hookT = Math.min(0, b.hookT + dt)
    if (hooks && alt && !b.altHeld && b.hookT === 0) {
      const p = c.pitch,
        cp = Math.cos(p),
        e: V3 = [b.pos[0], b.pos[1] + P.eye, b.pos[2]],
        r: V3 = [-s * cp * K.range, Math.sin(p) * K.range, -k * cp * K.range],
        q = col.ray(e, r, h3)
      if (q.t < 1 && !q.inside) {
        b.hook = [e[0] + r[0] * q.t + q.n[0] * 0.1, e[1] + r[1] * q.t + q.n[1] * 0.1, e[2] + r[2] * q.t + q.n[2] * 0.1]
        b.hookT = K.max
        ev.hook = [...b.hook]
      } else b.hookT = -0.3
    }
  }
  b.altHeld = alt
  const wasGround = b.ground,
    vy = v[1]
  slide(b, col, dt, wasGround)
  // grond zoeken
  const p: V3 = [b.pos[0], b.pos[1] + H[1], b.pos[2]]
  b.onCrane = false
  if (v[1] > 1.5 && !wasGround) b.ground = false
  else {
    const drop = wasGround ? M.step * 0.8 : 0.06,
      g = col.sweep(p, [0, -drop, 0], H, h1)
    if (g.brush && !g.inside && g.n[1] > 0.65) {
      b.pos[1] -= drop * g.t
      if (!wasGround) {
        b.hopT = 0
        ev.land = -vy
      }
      b.ground = true
      b.coyote = M.coyote
      b.onCrane = g.brush === col.crane
      if (v[1] < 0 || wasGround) {
        const into = v[0] * g.n[0] + v[1] * g.n[1] + v[2] * g.n[2]
        if (g.n[1] > 0.999) v[1] = 0
        else {
          v[1] = -(v[0] * g.n[0] + v[2] * g.n[2]) / g.n[1]
          void into
        }
      }
    } else b.ground = false
  }
  // springplaten
  if (b.padT <= 0)
    for (let i = 0; i < col.data.pads.length; i++) {
      const q = col.data.pads[i]
      if (Math.abs(b.pos[0] - q.p[0]) < 1.15 && Math.abs(b.pos[2] - q.p[2]) < 1.15 && Math.abs(b.pos[1] - q.p[1]) < 0.5) {
        const l = padLaunch(q, b.pos, col.g)
        b.vel[0] = l[0]
        b.vel[1] = l[1]
        b.vel[2] = l[2]
        b.ground = false
        b.padT = 0.5
        ev.pad = i
      }
    }
  return ev
}
export function padLaunch(q: { p: number[]; to: number[]; apex: number }, from: V3, g = M.gravity): V3 {
  const vy = Math.sqrt(2 * g * (q.apex - from[1])),
    t = vy / g + Math.sqrt((2 * (q.apex - q.to[1])) / g)
  return [(q.to[0] - from[0]) / t, vy, (q.to[2] - from[2]) / t]
}
function accel(v: V3, wx: number, wz: number, want: number, a: number, dt: number) {
  const l = Math.hypot(wx, wz)
  if (l < 0.01) return
  const dx = wx / l,
    dz = wz / l,
    cur = v[0] * dx + v[2] * dz,
    addv = want - cur
  if (addv <= 0) return
  const s = Math.min(a * dt * want, addv)
  v[0] += dx * s
  v[2] += dz * s
}
function slide(b: Body, col: Collider, dt: number, ground: boolean) {
  const p: V3 = [b.pos[0], b.pos[1] + H[1], b.pos[2]],
    v = b.vel
  let left = dt
  const planes: V3[] = []
  for (let it = 0; it < 5 && left > 1e-5; it++) {
    const d: V3 = [v[0] * left, v[1] * left, v[2] * left],
      h = col.sweep(p, d, H, h1)
    if (h.inside) {
      unstick(p, col)
      break
    }
    p[0] += d[0] * h.t
    p[1] += d[1] * h.t
    p[2] += d[2] * h.t
    if (!h.brush) break
    left *= 1 - h.t
    const n: V3 = [h.n[0], h.n[1], h.n[2]]
    if (Math.abs(n[1]) < 0.3 && (ground || v[1] < 2)) {
      // traptreden en lage randen
      const up = col.sweep(p, [0, M.step, 0], H, h2),
        rise = M.step * up.t,
        q: V3 = [p[0], p[1] + rise, p[2]],
        f: V3 = [v[0] * left, 0, v[2] * left],
        fl = Math.hypot(f[0], f[2])
      const min = 0.04
      if (fl < min && fl > 1e-6) {
        f[0] *= min / fl
        f[2] *= min / fl
      }
      const fw = col.sweep(q, f, H, h2)
      if (!fw.inside && fw.t > 0.05 && rise > 0.05) {
        q[0] += f[0] * fw.t
        q[2] += f[2] * fw.t
        const dn = col.sweep(q, [0, -rise, 0], H, h3)
        if (dn.brush && !dn.inside && dn.n[1] > 0.65) {
          p[0] = q[0]
          p[1] = q[1] - rise * dn.t
          p[2] = q[2]
          if (v[1] < 0) v[1] = 0
          left *= 1 - fw.t
          continue
        }
      }
    }
    planes.push(n)
    for (const q of planes) {
      const i = v[0] * q[0] + v[1] * q[1] + v[2] * q[2]
      if (i < 0) {
        v[0] -= q[0] * i * 1.001
        v[1] -= q[1] * i * 1.001
        v[2] -= q[2] * i * 1.001
      }
    }
  }
  b.pos[0] = p[0]
  b.pos[1] = p[1] - H[1]
  b.pos[2] = p[2]
}
function unstick(p: V3, col: Collider) {
  for (let r = 0.05; r < 1.6; r += 0.1)
    for (const d of [
      [0, 1, 0],
      [1, 0, 0],
      [-1, 0, 0],
      [0, 0, 1],
      [0, 0, -1]
    ] as V3[]) {
      const q: V3 = [p[0] + d[0] * r, p[1] + d[1] * r, p[2] + d[2] * r]
      if (!col.sweep(q, [0, 0, 0], H, h3).inside) {
        p[0] = q[0]
        p[1] = q[1]
        p[2] = q[2]
        return
      }
    }
}
export const fits = (pos: V3, col: Collider) => !col.sweep([pos[0], pos[1] + H[1] + 0.02, pos[2]], [0, 0, 0], H, h3).inside
export const HULL = H
export const clampPitch = (p: number) => clamp(p, -1.5, 1.5)
