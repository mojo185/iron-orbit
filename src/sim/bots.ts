// Bots: zelfde invoer als een speler. Lopen over een netwerk dat bij het laden uit de arena wordt berekend
import R from './rules.json' with { type: 'json' }
import { type V3, clamp, dist, norm, sub, mad, wrap, yawOf, pitchOf, Rng } from './math.ts'
import { Collider, newHit } from './collide.ts'
import { BTN, type Cmd, HULL, fits } from './move.ts'
import { World, type Player, eyeOf, centerOf, FALL, K, PROJ, W as ID, WEAPONS } from './world.ts'
type Link = { to: number; c: number; k: 0 | 1 | 2 | 3 | 4 | 5 } // lopen, springen, vallen, springplaat, blaaskoker, sprong over een gat
export class Nav {
  n: V3[] = []
  links: Link[][] = []
  cell = new Map<number, number[]>()
  S = 1.5
  constructor(col: Collider) {
    const S = this.S,
      h = newHit(),
      H = HULL
    col.setTime(0)
    const key = (x: number, z: number) => (x + 100) * 1000 + z + 100
    const [X0, X1, Z0, Z1, top] = col.data.nav,
      x0 = Math.round(X0 / S),
      x1 = Math.round(X1 / S),
      z0 = Math.round(Z0 / S),
      z1 = Math.round(Z1 / S)
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++) {
        let y = top,
          L: number[] = []
        for (let g = 0; g < 8; g++) {
          const r = col.sweep([x * S, y, z * S], [0, -30, 0], [0.05, 0, 0.05], h)
          if (r.inside) {
            y = r.brush!.lo[1] - 0.01
            if (y < -0.5) break
            continue
          }
          if (!r.brush) break
          y -= 30 * r.t
          if (y < -0.5) break
          if (r.brush !== col.crane && r.n[1] > 0.65 && fits([x * S, y + 0.3, z * S], col)) {
            L.push(this.n.length)
            this.n.push([x * S, y, z * S])
            this.links.push([])
          }
          y = r.brush.lo[1] - 0.01
        }
        if (L.length) this.cell.set(key(x, z), L)
      }
    for (const [k, L] of this.cell) {
      const x = Math.floor(k / 1000) - 100,
        z = (k % 1000) - 100
      for (const i of L) {
        const a = this.n[i]
        let open = 0
        for (let dx = -1; dx <= 1; dx++)
          for (let dz = -1; dz <= 1; dz++) {
            if (!dx && !dz) continue
            for (const j of this.cell.get(key(x + dx, z + dz)) ?? []) {
              const b = this.n[j],
                dy = b[1] - a[1],
                fl = Math.hypot(dx, dz) * S
              if (dy > 1.3 || dy < -11) continue
              const up = Math.max(a[1], b[1]) + (Math.abs(dy) > 1.0 || dy > 0.5 ? 0.06 : 0.5) + H[1],
                s = col.sweep([a[0], up, a[2]], [b[0] - a[0], 0, b[2] - a[2]], [0.36, 0.75, 0.36], h)
              if (s.inside || s.t < 1) continue
              // vallen kan alleen als er boven het doel geen vloer zit
              if (dy < -1 && !col.clear([b[0], up, b[2]], [b[0], b[1] + 0.3, b[2]])) continue
              if (Math.abs(dy) <= 1.0 && this.slope(col, a, b)) {
                this.links[i].push({ to: j, c: fl, k: 0 })
                open++
              } else if (dy > 0.5) this.links[i].push({ to: j, c: fl + 1.5, k: 1 })
              else if (dy < -0.5) this.links[i].push({ to: j, c: fl + 1 + -dy * 0.15, k: 2 })
            }
          }
        if (open < 8) for (const l of this.links[i]) l.c += 0.5
      }
    }
    for (const q of col.data.pads) {
      const a = this.near(q.p as V3),
        b = this.near(q.to as V3)
      if (a >= 0 && b >= 0) this.links[a].push({ to: b, c: 9, k: 3 })
    }
    for (const q of col.data.jumps ?? []) {
      const a = this.near(q.p as V3),
        b = this.near(q.to as V3)
      if (a < 0 || b < 0) continue
      const c = 4 + dist(q.p as V3, q.to as V3)
      this.links[a].push({ to: b, c, k: 5 })
      if (q.back) this.links[b].push({ to: a, c, k: 5 })
    }
    for (const w of col.data.winds ?? []) {
      const a = this.near([(w.b[0] + w.b[3]) / 2, w.b[1], (w.b[2] + w.b[5]) / 2])
      for (const e of w.exits) {
        const b = this.near(e as V3)
        if (a >= 0 && b >= 0) this.links[a].push({ to: b, c: 6 + e[1] * 0.4, k: 4 })
      }
    }
    // heet metaal en straling: liever eromheen
    const hot = (col.data.hazards ?? []).filter(z => z.t === 'gloed' || z.t === 'straling')
    if (hot.length) {
      const bad = this.n.map(p => hot.some(z => col.inside(z, p, 0.15)))
      for (const L of this.links) for (const l of L) if (bad[l.to]) l.c += 6
    }
    for (let i = 0; i < this.n.length; i++)
      for (const l of this.links[i]) for (const q of col.data.pads) if (l.k !== 3 && dist(this.n[l.to], q.p as V3) < 1.7) l.c += 4
  }
  slope(col: Collider, a: V3, b: V3) {
    const h = newHit()
    let y = a[1]
    for (let i = 1; i <= 5; i++) {
      const t = i / 5,
        r = col.ray([a[0] + (b[0] - a[0]) * t, y + 0.6, a[2] + (b[2] - a[2]) * t], [0, -1.3, 0], h)
      if (!r.brush || r.inside) return false
      y += 0.6 - 1.3 * r.t
    }
    return Math.abs(y - b[1]) < 0.4
  }
  near(p: V3, R = 2): number {
    let b = -1,
      bd = 1e9
    const S = this.S,
      x = Math.round(p[0] / S),
      z = Math.round(p[2] / S)
    for (let r = 0; r <= R && b < 0; r++)
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++)
          for (const k of this.cell.get((x + i + 100) * 1000 + z + j + 100) ?? []) {
            const q = this.n[k],
              dy = p[1] - q[1],
              d = Math.hypot(p[0] - q[0], p[2] - q[2]) + (dy < -0.7 ? 8 : 0) + Math.abs(dy) * 1.5
            if (d < bd) {
              bd = d
              b = k
            }
          }
    return b
  }
  /** A* met binaire hoop */
  path(a: number, b: number): Link[] {
    if (a < 0 || b < 0 || a === b) return []
    const g = new Map<number, number>([[a, 0]]),
      from = new Map<number, [number, Link]>(),
      H: [number, number][] = [[0, a]],
      done = new Set<number>(),
      T = this.n[b]
    const push = (e: [number, number]) => {
      let i = H.push(e) - 1
      while (i) {
        const p = (i - 1) >> 1
        if (H[p][0] <= H[i][0]) break
        ;[H[p], H[i]] = [H[i], H[p]]
        i = p
      }
    }
    const pop = () => {
      const r = H[0],
        l = H.pop()!
      if (H.length) {
        H[0] = l
        let i = 0
        for (;;) {
          let m = i
          const c = 2 * i + 1
          if (c < H.length && H[c][0] < H[m][0]) m = c
          if (c + 1 < H.length && H[c + 1][0] < H[m][0]) m = c + 1
          if (m === i) break
          ;[H[m], H[i]] = [H[i], H[m]]
          i = m
        }
      }
      return r
    }
    while (H.length) {
      const [, u] = pop()
      if (u === b) {
        const o: Link[] = []
        let k = b
        while (k !== a) {
          const [p, l] = from.get(k)!
          o.push(l)
          k = p
        }
        return o.reverse()
      }
      if (done.has(u)) continue
      done.add(u)
      const gu = g.get(u)!
      for (const l of this.links[u]) {
        const c = gu + l.c
        if (c < (g.get(l.to) ?? 1e9)) {
          g.set(l.to, c)
          from.set(l.to, [u, l])
          push([c + dist(this.n[l.to], T) * 0.8, l.to])
        }
      }
    }
    return []
  }
}
const mid = (b: number[]): V3 => [(b[0] + b[3]) / 2, b[1], (b[2] + b[5]) / 2]
type Brain = {
  path: Link[]
  goalT: number
  target: number
  seenT: number
  lostT: number
  lastPos: V3
  ex: number
  ey: number
  exT: number
  strafe: number
  strafeT: number
  stuck: number
  prev: V3
  think: number
  hop: number
  style: number
  pref: number
  goal: number
  yaw: number
  pitch: number
  next: number
  visible: boolean
  lookT: number
  lookYaw: number
  fly: V3 | null
}
export class Bots {
  nav: Nav
  w: World
  brains = new Map<number, Brain>()
  rng = new Rng(77)
  constructor(w: World, nav?: Nav) {
    this.w = w
    this.nav = nav ?? new Nav(w.col)
  }
  step(dt: number) {
    for (const p of this.w.players) if (p.bot >= 0) this.drive(p, dt)
    for (const id of this.brains.keys()) if (!this.w.get(id)) this.brains.delete(id)
  }
  drive(p: Player, dt: number) {
    const W = this.w,
      L = R.bots[p.bot],
      r = this.rng
    let b = this.brains.get(p.id)
    if (!b)
      this.brains.set(
        p.id,
        (b = {
          path: [],
          goalT: 0,
          target: -1,
          seenT: 0,
          lostT: 9,
          lastPos: [0, 0, 0],
          ex: 0,
          ey: 0,
          exT: 0,
          strafe: 1,
          strafeT: 0,
          stuck: 0,
          prev: [0, 0, 0],
          think: r.next() * 0.2,
          hop: 0,
          style: r.next(),
          pref: 1 + Math.floor(r.next() * (WEAPONS.length - 2)),
          goal: -1,
          yaw: p.yaw,
          pitch: 0,
          next: 0,
          visible: false,
          lookT: 0,
          lookYaw: 0,
          fly: null
        })
      )
    if (!p.alive) {
      b.path = []
      b.goalT = 0
      b.target = -1
      b.yaw = p.yaw
      p.cmd = { ...p.cmd, mx: 0, mz: 0, btn: 0 }
      return
    }
    if (p.respawn !== 0) {
      p.respawn = 0
      b.yaw = p.yaw
      b.pitch = 0
    }
    const pos = p.body.pos,
      eye = eyeOf(p)
    b.think -= dt
    b.goalT -= dt
    b.exT -= dt
    b.strafeT -= dt
    b.lostT += dt
    if (b.think <= 0) {
      b.think = 0.1 + r.next() * 0.05
      this.look(p, b, L)
    }
    const t = b.target >= 0 ? W.get(b.target) : undefined
    if ((t && !t.alive) || !t) {
      if (b.target >= 0) {
        b.target = -1
        b.goalT = Math.min(b.goalT, 0.3)
      }
      b.visible = false
    }
    if (b.visible) b.seenT += dt
    else b.seenT = Math.max(0, b.seenT - dt * 0.7)
    if (b.goalT <= 0 || (!b.path.length && b.goalT < 3)) this.plan(p, b, L, t)
    // route volgen
    let mx = 0,
      mz = 0,
      btn = 0
    let wp: V3 | null = null,
      link = b.path[0]
    while (link) {
      wp = this.nav.n[link.to]
      const d = Math.hypot(wp[0] - pos[0], wp[2] - pos[2])
      if (d < (link.k === 5 ? 3 : link.k === 3 ? 2 : 0.8) && Math.abs(wp[1] - pos[1]) < 1.6 && (link.k !== 5 || p.body.ground)) {
        b.path.shift()
        link = b.path[0]
        if (!link) wp = null
        continue
      }
      break
    }
    if (link && wp) {
      let tx = wp[0],
        tz = wp[2]
      if (link.k === 3 && p.body.padT <= 0 && p.body.ground) {
        const q = W.col.data.pads.reduce((a, c) => (dist(c.p as V3, pos) < dist(a.p as V3, pos) ? c : a))
        tx = q.p[0]
        tz = q.p[2]
      }
      const d = Math.hypot(tx - pos[0], tz - pos[2]) || 1
      mx = (tx - pos[0]) / d
      mz = (tz - pos[2]) / d
      if (link.k === 4) {
        // in de luchtstroom midden blijven tot de verdieping bereikt is
        const q = W.col.data.winds!.reduce((a, c) => (dist(mid(c.b), pos) < dist(mid(a.b), pos) ? c : a)),
          m = mid(q.b)
        if (pos[1] < wp[1] + 0.5) {
          const l = Math.hypot(m[0] - pos[0], m[2] - pos[2])
          mx = l > 0.3 ? (m[0] - pos[0]) / l : 0
          mz = l > 0.3 ? (m[2] - pos[2]) / l : 0
        }
      }
      if (link.k === 1 && d < 1.9 && p.body.ground) btn |= BTN.jump
      if (link.k === 5) {
        if (p.body.ground) {
          // aanloop tot de rand, dan springen
          if (!this.floor(pos, mx * 0.7, mz * 0.7)) btn |= BTN.jump
        } else {
          ;[mx, mz] = this.land(p, wp)
        }
      }
      if (!p.body.ground && p.body.vel[1] > 9) {
        mx *= 0.1
        mz *= 0.1
      }
      b.stuck += dt
      if (b.stuck > 0.7) {
        if (dist(b.prev, pos) < 0.5) {
          if (r.next() < 0.6) btn |= BTN.jump
          if (++b.next > 2) {
            b.path = []
            b.goalT = 0
            b.next = 0
            mx = r.range(-1, 1)
            mz = r.range(-1, 1)
          }
        } else b.next = 0
        b.prev = [...pos]
        b.stuck = 0
      }
    }
    // laatste stap naar een voorwerp dat net naast het net ligt
    if (!link && b.goal >= 0 && W.items[b.goal].wait <= 0) {
      const q = W.items[b.goal].p,
        d = Math.hypot(q[0] - pos[0], q[2] - pos[2])
      if (d > 0.3 && d < 2.6 && Math.abs(q[1] - pos[1]) < 1) {
        mx = (q[0] - pos[0]) / d
        mz = (q[2] - pos[2]) / d
      }
    }
    // niet de uitbarsting in lopen: wachten tot hij voorbij is, en eruit als je er al staat
    for (const z of W.col.data.hazards ?? []) {
      if (!z.every || !W.col.hazard(z, W.time)) continue
      const q = z.b,
        In = (x: number, y: number, c: number, m: number) => x > q[0] - m && x < q[3] + m && y < q[4] && c > q[2] - m && c < q[5] + m
      if (In(pos[0], pos[1], pos[2], 0.6)) {
        const s = pos[0] < (q[0] + q[3]) / 2 ? -1 : 1
        mx = s
        mz = 0
      } else if (In(pos[0] + mx * 2, pos[1], pos[2] + mz * 2, 0.5)) mx = mz = 0
    }
    // vechten: opzij bewegen en op eigen afstand blijven, zolang er vloer is
    const wantItem = b.goal >= 0 && (p.health < 45 || b.path.length < 5),
      fight = b.visible && t && b.seenT > L.react * 0.6
    if (fight && t && !wantItem && link?.k !== 5) {
      const d = sub(t.body.pos, pos),
        l = Math.hypot(d[0], d[2]) || 1,
        fx = d[0] / l,
        fz = d[2] / l,
        best = [14, 6, 12, 26, 11, 13, 10, 12, 14][p.wep]
      if (b.strafeT <= 0) {
        b.strafe = r.next() < 0.5 ? -1 : 1
        b.strafeT = r.range(0.4, 1.3)
        if (r.next() < L.dodge * 0.35 && !W.col.data.void) btn |= BTN.dodge
      }
      const f = clamp((l - best) / 6, -1, 1)
      const cx = -fz * b.strafe + fx * f,
        cz = fx * b.strafe + fz * f,
        cl = Math.hypot(cx, cz) || 1
      if (this.floor(pos, cx / cl, cz / cl)) {
        mx = cx / cl
        mz = cz / cl
      } else {
        b.strafe *= -1
        b.strafeT = 0.5
        mx *= 0.5
        mz *= 0.5
      }
      if (r.next() < L.jump * dt * 1.2 && this.safe(pos, mx, mz)) btn |= BTN.jump
    } else if (link && link.k === 0 && b.path.length > 4 && p.body.ground) {
      // doorspringen op rechte stukken
      const q = this.nav.n[b.path[3].to],
        k = b.path.slice(0, 4).every(x => x.k === 0) && Math.abs(q[1] - pos[1]) < 0.3
      if (k) {
        const d = Math.hypot(q[0] - pos[0], q[2] - pos[2]) || 1
        if ((mx * (q[0] - pos[0]) + mz * (q[2] - pos[2])) / d > 0.9 && (b.hop -= dt) < 0) {
          if (r.next() < L.jump && this.safe(pos, mx, mz)) btn |= BTN.jump
          else b.hop = 1
        }
      }
    }
    // door een springplaat weggeschoten: de vlucht afmaken, ook als dat niet de bedoeling was
    if (p.body.padT > 0) b.fly = W.col.data.pads.reduce((a, c) => (dist(c.p as V3, pos) < dist(a.p as V3, pos) ? c : a)).to as V3
    else if (p.body.ground) b.fly = null
    if (W.col.data.void && b.fly && !p.body.ground) {
      ;[mx, mz] = this.land(p, b.fly)
      btn &= ~BTN.dodge
    }
    // boven de leegte: terug naar de dichtstbijzijnde vloer sturen
    if (W.col.data.void && !b.fly && !p.body.ground && (!link || link.k < 3) && p.body.padT <= 0) {
      const g = W.col.g,
        vy = p.body.vel[1],
        k = Math.max(0.25, (vy + Math.sqrt(vy * vy + g)) / g)
      if (!this.under(pos, p.body.vel, k)) {
        const n = this.nav.near([pos[0], pos[1] - 1, pos[2]], 5),
          q = n >= 0 ? this.nav.n[n] : null
        if (q) {
          const d = Math.hypot(q[0] - pos[0], q[2] - pos[2]) || 1
          mx = (q[0] - pos[0]) / d
          mz = (q[2] - pos[2]) / d
          btn &= ~BTN.dodge
          if (d > 4 && p.body.dodge <= 0 && p.body.vel[1] < 0) btn |= BTN.dodge
        }
      }
    }
    // richten
    let ty: number,
      tp = 0,
      shoot = 0
    if (t && (b.visible || b.lostT < 1.2)) {
      const w = WEAPONS[p.wep],
        c = b.visible ? centerOf(t) : ([b.lastPos[0], b.lastPos[1] + 1, b.lastPos[2]] as V3)
      if (b.exT <= 0) {
        b.exT = r.range(0.25, 0.6)
        const q =
          ((L.error * Math.PI) / 180) *
          (b.seenT < 0.8 ? 1.25 : 0.85) *
          (1 + Math.min(1, Math.hypot(t.body.vel[0], t.body.vel[2]) / 22)) *
          0.62
        b.ex = r.gauss() * q
        b.ey = r.gauss() * q * 0.55
      }
      let aim: V3 = c
      const f = w.fire,
        D = dist(eye, c)
      if (f.speed && b.visible) {
        const tt = (D / f.speed) * L.lead
        const low = f.radius && t.body.ground ? -0.75 : 0
        aim = [c[0] + t.body.vel[0] * tt, c[1] + low, c[2] + t.body.vel[2] * tt]
        if (!W.col.clear(eye, aim)) aim = c
        // boogbaan: hoger mikken voor wat onderweg valt
        const g = FALL[PROJ.indexOf(f.proj!)] * W.fall,
          ft = D / f.speed
        if (g) aim = [aim[0], aim[1] + 0.5 * g * ft * ft - 2.2 * W.fall * ft, aim[2]]
      }
      const d = sub(aim, eye)
      ty = yawOf(d) + b.ex
      tp = pitchOf(d) + b.ey
      if (b.visible && b.seenT > L.react && Math.abs(wrap(b.yaw - yawOf(d))) < 0.3) {
        if ((p.wep === ID.comet || p.wep === ID.payload || p.wep === ID.geode) && D < 3.5) shoot = 0
        else if (p.wep === ID.singularity && D < 6) shoot = L.dodge > 0.3 ? 2 : 0
        else shoot = D < w.range ? 1 : 0
        if (shoot && r.next() > L.fire && p.wep !== 0) shoot = 0
        if (shoot && p.wep === 0 && Math.sin(W.time * 3 + p.id * 2) > L.fire * 1.6 - 0.5) shoot = 0
        if (shoot && p.wep === 1 && D > 12 && L.dodge > 0.3) shoot = 2
        if (shoot && p.wep === ID.cascade && t.body.ground && D < 13 && p.ammo[p.wep] > 25 && r.next() < 0.02) shoot = 2
        if (shoot && p.wep === ID.payload && D < 15 && r.next() < 0.3) shoot = 2
      }
    } else {
      b.lookT -= dt
      if (b.lookT < 0) {
        b.lookT = r.range(1, 3)
        b.lookYaw = r.range(-0.7, 0.7)
      }
      ty = mx || mz ? yawOf([mx, 0, mz]) + b.lookYaw * 0.5 : b.yaw + b.lookYaw * dt
      tp = link && wp ? clamp((wp[1] - pos[1]) * 0.08, -0.4, 0.4) : 0
    }
    const k = 1 - Math.exp(-L.turn * dt * 1.6),
      dy = wrap(ty - b.yaw)
    b.yaw = wrap(b.yaw + clamp(dy * k, -L.turn * dt * 1.6, L.turn * dt * 1.6))
    b.pitch += clamp((tp - b.pitch) * k, -0.1, 0.1)
    if (shoot === 1) btn |= BTN.fire
    else if (shoot === 2) btn |= BTN.alt
    if (p.wep === ID.geode && t && !p.altHeld && L.dodge > 0.3)
      for (const q of W.projs) if (q.owner === p.id && q.kind === K.crystal && dist(q.pos, centerOf(t)) < 3) btn |= BTN.alt
    if (p.wep === 2 && shoot && !p.body.ground && pos[1] < 0) btn &= ~BTN.fire
    // wapenkeuze op afstand
    let wep = p.cmd.wep
    if (!p.has[wep]) wep = 0
    const D = t && b.visible ? dist(t.body.pos, pos) : 15
    let bs = -1
    for (let i = 0; i < WEAPONS.length; i++)
      if (p.has[i] && p.ammo[i] !== 0) {
        let s = [
          1,
          D < 9 ? 5 : D < 14 ? 2.2 : 0.5,
          D < 4 ? 1.5 : D < 28 ? 4.4 : 2,
          D > 14 ? 4.6 : 2.4,
          D < 18 ? 3.6 : 1.4,
          D < 4 ? 0.8 : D < 20 ? 3.7 : 0.9,
          D < 17 ? 4.3 : 0.4,
          D < 4 ? 0.6 : D < 16 ? 2.9 : 0.8,
          t && b.visible && D < 28 ? 7 : 0.6
        ][i]
        if (p.bot === 0) s = i ? 2 : 1
        if (i === b.pref) s *= 1.25
        if (i === p.wep) s *= 1.2
        if (s > bs) {
          bs = s
          wep = i
        }
      }
    // beweging omzetten naar kijkrichting
    const s = Math.sin(b.yaw),
      c = Math.cos(b.yaw)
    p.cmd = { seq: p.cmd.seq + 1, mx: mx * c - mz * s, mz: mx * s + mz * c, yaw: b.yaw, pitch: clamp(b.pitch, -1.4, 1.4), btn, wep }
  }
  /** Stuurrichting in de lucht waarmee de landing op het doel uitkomt */
  land(p: Player, to: V3): [number, number] {
    const { pos, vel: v } = p.body,
      g = this.w.col.g,
      k = (v[1] + Math.sqrt(Math.max(0, v[1] * v[1] + 2 * g * (pos[1] - to[1])))) / g,
      x = to[0] - pos[0] - v[0] * k,
      z = to[2] - pos[2] - v[2] * k,
      l = Math.hypot(x, z)
    return l > 0.4 ? [x / l, z / l] : [0, 0]
  }
  /** Is er vloer onder de plek waar de speler over k seconden is? */
  under(p: V3, v: V3, k: number) {
    return this.w.col.ray([p[0] + v[0] * k, p[1] + 0.3, p[2] + v[2] * k], [0, -12, 0]).t < 1
  }
  /** Bij leegte: is er ook na een sprong nog vloer? */
  safe(p: V3, mx: number, mz: number) {
    if (!this.w.col.data.void) return true
    const k = 20 / this.w.col.g
    return this.under(p, [mx * 10, 0, mz * 10], k * 0.45) && this.under(p, [mx * 10, 0, mz * 10], k * 0.9)
  }
  floor(p: V3, dx: number, dz: number) {
    return this.w.col.ray([p[0] + dx * 1.4, p[1] + 0.6, p[2] + dz * 1.4], [0, -2.2, 0]).t < 1
  }
  look(p: Player, b: Brain, L: (typeof R.bots)[0]) {
    const W = this.w,
      eye = eyeOf(p)
    let best: Player | null = null,
      bd = 1e9
    void L
    for (const o of W.players) {
      if (o === p || !o.alive || W.friends(p, o)) continue
      const d = dist(eye, centerOf(o))
      let s = d * (o.id === b.target ? 0.65 : 1) * (0.7 + o.health / 330)
      const dir = norm(sub(centerOf(o), eye)),
        f = Math.abs(wrap(yawOf(dir) - b.yaw))
      if ((f > 1.05 && d > 5 && !(p.hurtT < 0.8)) || s > bd) continue
      if (!W.col.clear(eye, eyeOf(o)) && !W.col.clear(eye, centerOf(o))) continue
      best = o
      bd = s
    }
    if (best) {
      if (best.id !== b.target) {
        b.seenT = 0
        b.target = best.id
      }
      b.visible = true
      b.lostT = 0
      b.lastPos = mad(best.body.pos, best.body.vel, 0.15)
    } else if (b.visible) {
      b.visible = false
      b.lostT = 0
      b.goalT = Math.min(b.goalT, 0.2)
    }
  }
  plan(p: Player, b: Brain, L: (typeof R.bots)[0], t?: Player) {
    const W = this.w,
      pos = p.body.pos,
      a = this.nav.near(pos)
    b.goalT = 4 + this.rng.next() * 2
    let best = 0.4,
      goal = -1,
      item = -1
    W.items.forEach((it, i) => {
      if (it.wait > (it.t === 'singularity' ? L.greed / 10 : L.greed > 40 ? 3 : 0)) return
      const d = dist(pos, it.p)
      if (d > L.greed && L.greed < 60) return
      let v = 0
      if (it.t === 'health') v = p.health < 90 ? (100 - p.health) / 18 : 0
      else if (it.t === 'mega') v = 6
      else if (it.t === 'armor') v = p.armor < 80 ? 2 : 0
      else if (it.t === 'bigarmor') v = p.armor < 70 ? 7 : 0
      else {
        const w = WEAPONS.findIndex(x => x.id === it.t)
        v = p.has[w] ? (p.ammo[w] < WEAPONS[w].ammo * 0.4 ? 2.5 : 0) : w === ID.singularity ? 11 : w === b.pref ? 7 : 5
      }
      v = (v * (0.7 + this.rng.next() * 0.6)) / (d * 0.12 + 1)
      if (v > best) {
        best = v
        goal = this.nav.near(it.p)
        item = i
      }
    })
    if (t && b.lostT < 6 && best < 1.6 && p.health > 40) {
      goal = this.nav.near(b.lastPos)
      item = -1
    }
    if (goal < 0) {
      const o = W.players.filter(x => x !== p && x.alive && !W.friends(p, x))
      goal =
        o.length && this.rng.next() < 0.5 + b.style * 0.4
          ? this.nav.near(this.rng.pick(o).body.pos)
          : Math.floor(this.rng.next() * this.nav.n.length)
    }
    b.goal = item
    b.path = this.nav.path(a, goal)
  }
}
export type { Cmd }
