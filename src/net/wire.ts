// Compacte berichten: invoer (speler naar host) en toestand (host naar speler)
import type { Cmd, Body } from '../sim/move.ts'
import { WEAPONS, type World, type Player } from '../sim/world.ts'
/** Ophogen als berichten veranderen; oude en nieuwe versies kunnen niet samen spelen */
export const VERSION = 5
export type SnapP = {
  id: number
  alive: boolean
  ground: boolean
  charge: boolean
  prot: boolean
  pos: [number, number, number]
  vel: [number, number, number]
  yaw: number
  pitch: number
  health: number
  armor: number
  wep: number
  score: number
  deaths: number
}
export type Snap = {
  time: number
  left: number
  ended: number
  /** Punten van rood en blauw */
  teams: [number, number]
  ack: number
  items: number
  ps: SnapP[]
  own: { body: Body; ammo: number[]; has: boolean[]; cool: number; respawn: number; charge: number } | null
}
export function packCmds(c: Cmd[]): ArrayBuffer {
  const b = new ArrayBuffer(2 + c.length * 16),
    d = new DataView(b)
  d.setUint8(0, 1)
  d.setUint8(1, c.length)
  c.forEach((k, i) => {
    const o = 2 + i * 16
    d.setUint32(o, k.seq)
    d.setInt8(o + 4, Math.round(k.mx * 127))
    d.setInt8(o + 5, Math.round(k.mz * 127))
    d.setFloat32(o + 6, k.yaw)
    d.setFloat32(o + 10, k.pitch)
    d.setUint8(o + 14, k.btn)
    d.setUint8(o + 15, k.wep)
  })
  return b
}
/** Zelfde afronding als over de lijn, zodat voorspelling en host gelijk rekenen */
export const quant = (c: Cmd): Cmd => ({
  ...c,
  mx: Math.round(c.mx * 127) / 127,
  mz: Math.round(c.mz * 127) / 127,
  yaw: Math.fround(c.yaw),
  pitch: Math.fround(c.pitch)
})
export function readCmds(b: ArrayBuffer): Cmd[] {
  const d = new DataView(b),
    out: Cmd[] = []
  if (b.byteLength < 2 || d.getUint8(0) !== 1) return out
  const n = Math.min(d.getUint8(1), 8)
  if (b.byteLength < 2 + n * 16) return out
  for (let i = 0; i < n; i++) {
    const o = 2 + i * 16,
      y = d.getFloat32(o + 6),
      p = d.getFloat32(o + 10)
    if (!Number.isFinite(y) || !Number.isFinite(p)) continue
    out.push({
      seq: d.getUint32(o),
      mx: d.getInt8(o + 4) / 127,
      mz: d.getInt8(o + 5) / 127,
      yaw: y,
      pitch: p,
      btn: d.getUint8(o + 14),
      wep: Math.min(WEAPONS.length - 1, d.getUint8(o + 15))
    })
  }
  return out
}
const i16 = (v: number) => Math.max(-32767, Math.min(32767, Math.round(v)))
export function packSnap(w: World, me: Player | undefined, ack: number): ArrayBuffer {
  const n = w.players.length,
    b = new ArrayBuffer(28 + n * 25 + (me ? 55 + 16 + 2 + WEAPONS.length : 0)),
    d = new DataView(b)
  d.setUint8(0, 2)
  d.setFloat64(1, w.time)
  d.setFloat32(9, w.left)
  d.setUint8(13, Math.ceil(w.ended * 10))
  d.setUint32(14, ack)
  let it = 0
  w.items.forEach((x, i) => {
    if (x.wait <= 0) it |= 1 << i
  })
  d.setUint32(18, it >>> 0)
  d.setUint8(22, n)
  d.setUint8(23, me ? 1 : 0)
  d.setInt16(24, w.teams[0])
  d.setInt16(26, w.teams[1])
  let o = 28
  for (const p of w.players) {
    d.setUint8(o, p.id)
    d.setUint8(o + 1, (p.alive ? 1 : 0) | (p.body.ground ? 2 : 0) | (p.charge > 0 ? 4 : 0) | (p.protect > 0 ? 8 : 0))
    for (let i = 0; i < 3; i++) {
      d.setInt16(o + 2 + i * 2, i16(p.body.pos[i] * 100))
      d.setInt16(o + 8 + i * 2, i16(p.body.vel[i] * 100))
    }
    d.setInt16(o + 14, i16(p.yaw * 10000))
    d.setInt16(o + 16, i16(p.pitch * 10000))
    d.setUint8(o + 18, Math.max(0, Math.ceil(p.health)))
    d.setUint8(o + 19, Math.ceil(p.armor))
    d.setUint8(o + 20, p.wep)
    d.setInt16(o + 21, p.score)
    d.setUint16(o + 23, p.deaths)
    o += 25
  }
  if (me) {
    const q = me.body
    for (let i = 0; i < 3; i++) {
      d.setFloat32(o, q.pos[i])
      d.setFloat32(o + 12, q.vel[i])
      o += 4
    }
    o += 12
    for (const v of [q.coyote, q.dodge, q.hopT, q.padT, me.cool, me.respawn, me.charge, ...q.hook, q.hookT]) {
      d.setFloat32(o, v)
      o += 4
    }
    d.setUint8(o++, (q.ground ? 1 : 0) | (q.jumpHeld ? 2 : 0) | (q.dodgeHeld ? 4 : 0) | (q.onCrane ? 8 : 0) | (q.altHeld ? 16 : 0))
    let h = 0
    me.has.forEach((x, i) => {
      if (x) h |= 1 << i
    })
    d.setUint16(o, h)
    o += 2
    for (const a of me.ammo) d.setInt8(o++, a)
  }
  return b
}
export function readSnap(b: ArrayBuffer): Snap | null {
  const d = new DataView(b)
  if (b.byteLength < 28 || d.getUint8(0) !== 2) return null
  const n = d.getUint8(22),
    s: Snap = {
      time: d.getFloat64(1),
      left: d.getFloat32(9),
      ended: d.getUint8(13) / 10,
      teams: [d.getInt16(24), d.getInt16(26)],
      ack: d.getUint32(14),
      items: d.getUint32(18),
      ps: [],
      own: null
    }
  let o = 28
  for (let i = 0; i < n; i++) {
    const f = d.getUint8(o + 1),
      g = (k: number, q: number) => d.getInt16(o + k) / q
    s.ps.push({
      id: d.getUint8(o),
      alive: !!(f & 1),
      ground: !!(f & 2),
      charge: !!(f & 4),
      prot: !!(f & 8),
      pos: [g(2, 100), g(4, 100), g(6, 100)],
      vel: [g(8, 100), g(10, 100), g(12, 100)],
      yaw: g(14, 10000),
      pitch: g(16, 10000),
      health: d.getUint8(o + 18),
      armor: d.getUint8(o + 19),
      wep: d.getUint8(o + 20),
      score: d.getInt16(o + 21),
      deaths: d.getUint16(o + 23)
    })
    o += 25
  }
  if (d.getUint8(23)) {
    const F = () => {
        const v = d.getFloat32(o)
        o += 4
        return v
      },
      pos: [number, number, number] = [F(), F(), F()],
      vel: [number, number, number] = [F(), F(), F()],
      coyote = F(),
      dodge = F(),
      hopT = F(),
      padT = F(),
      cool = F(),
      respawn = F(),
      charge = F(),
      hook: [number, number, number] = [F(), F(), F()],
      hookT = F(),
      f = d.getUint8(o++),
      h = d.getUint16(o)
    o += 2
    s.own = {
      body: {
        pos,
        vel,
        coyote,
        dodge,
        hopT,
        padT,
        hook,
        hookT,
        ground: !!(f & 1),
        jumpHeld: !!(f & 2),
        dodgeHeld: !!(f & 4),
        onCrane: !!(f & 8),
        altHeld: !!(f & 16)
      },
      cool,
      respawn,
      charge,
      has: WEAPONS.map((_, i) => !!(h & (1 << i))),
      ammo: WEAPONS.map(() => d.getInt8(o++))
    }
  }
  return s
}
