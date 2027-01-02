// Een potje: alleen, als host of als gast. Voor het beeld zien ze er hetzelfde uit
import type { LevelData } from '../sim/collide.ts'
import { Bots, Nav } from '../sim/bots.ts'
import { BTN, type Cmd, move } from '../sim/move.ts'
import { type Ev, type ModeId, modeId, type Player, RULES, W, WEAPONS, World } from '../sim/world.ts'
import { pickSkins, skinOf } from '../skins.ts'
import { lerp, wrap, type V3 } from '../sim/math.ts'
import { connect, type Link } from './net.ts'
import { packCmds, packSnap, quant, readCmds, readSnap, type Snap, VERSION } from './wire.ts'
export type Opts = {
  name: string
  team: number
  skin: string
  mode: ModeId
  level: number
  bots: number
  minutes: number
  score: number
}
export interface Session {
  w: World
  me: number
  code: string
  online: boolean
  host: boolean
  ready: boolean
  rtt: Map<number, number>
  step(c: Cmd): Ev[]
  offset: V3
  close(): void
  onGone: (why: string) => void
  predictShot: boolean
}
type Row = [id: number, name: string, team: number, bot: number, skin: string]
/** Deelnemers in totaal, hoeveel daarvan mensen mogen zijn, en hoeveel verschillende skins er tegelijk worden geladen */
const MAX = 16,
  HUMANS = 8,
  LOOKS = 8,
  names = RULES.botNames
const navs = new Map<string, Nav>()
/** Looproutes zijn per map altijd gelijk, dus maar één keer uitrekenen */
export const sharedNav = (w: World) => {
  const id = w.col.data.id
  let n = navs.get(id)
  if (!n) navs.set(id, (n = new Nav(w.col)))
  return n
}
const clean = (s: unknown) =>
  String(s ?? '')
    .replace(/[^\p{L}\p{N} _.\-]/gu, '')
    .slice(0, 14)
    .trim() || 'Piloot'
export class HostSession implements Session {
  w: World
  me: number
  bots: Bots
  link: Link | null = null
  code = ''
  online = false
  host = true
  ready = true
  rtt = new Map<number, number>()
  offset: V3 = [0, 0, 0]
  onGone = (_: string) => {}
  predictShot = false
  onJoin = (_: string) => {}
  o: Opts
  q = new Map<string, { id: number; cmds: Cmd[]; last: number; seen: number }>()
  n = 0
  worker: Worker | null = null
  constructor(level: LevelData, o: Opts, code = '') {
    this.o = o
    this.w = new World(level, (Math.random() * 1e9) | 0, o.minutes, o.score, o.mode)
    this.bots = new Bots(this.w, sharedNav(this.w))
    this.me = this.w.addPlayer(clean(o.name), o.team, -1, skinOf(o.skin).id).id
    this.fill()
    if (code) {
      this.code = code
      this.online = true
      const L = (this.link = connect(code, () => {}))
      L.onJoin = id => L.send({ t: 'host', v: VERSION, full: this.humans() >= HUMANS, map: this.w.col.data.id }, id)
      L.onLeave = id => {
        const p = this.q.get(id)
        if (p) {
          this.q.delete(id)
          this.w.removePlayer(p.id)
          this.fill()
          this.roster()
        }
      }
      L.onMsg = (m, id) => this.msg(m as Record<string, unknown>, id)
      L.onFast = (b, id) => {
        const p = this.q.get(id)
        if (!p) return
        p.seen = performance.now()
        for (const c of readCmds(b)) if (c.seq > p.last && !p.cmds.some(x => x.seq === c.seq)) p.cmds.push(c)
        p.cmds.sort((a, b) => a.seq - b.seq)
        if (p.cmds.length > 20) p.cmds.splice(0, p.cmds.length - 20)
      }
    }
  }
  humans() {
    return this.w.players.filter(p => p.bot < 0).length
  }
  fill() {
    const want = Math.max(0, Math.min(this.o.bots, MAX - this.humans()))
    let b = this.w.players.filter(p => p.bot >= 0)
    const n = (t: number) => this.w.players.filter(p => p.team === t).length,
      big = () => (n(0) > n(1) ? 0 : 1),
      drop = (t: number) => {
        // haal een bot weg uit het grootste team, zodat de teams gelijk blijven
        const i = b.findLastIndex(p => p.team === t),
          [p] = b.splice(i < 0 ? b.length - 1 : i, 1)
        this.w.removePlayer(p.id)
      }
    while (b.length > want) drop(big())
    if (this.w.mode.teams && Math.abs(n(0) - n(1)) > 1 && b.some(p => p.team === big())) drop(big())
    while (b.length < want) {
      const used = new Set(this.w.players.map(p => p.name)),
        nm = names.find((n, i) => !used.has(n) && (Math.random() < 0.5 || i > 8)) ?? names.find(n => !used.has(n))!
      const t = n(0) === n(1) ? 1 - this.o.team : 1 - big(),
        worn = this.w.players.map(p => p.skin),
        looks = [...new Set(worn)],
        // bij een vol potje delen bots een skin, zodat een telefoon er nooit meer dan acht hoeft te laden
        skin =
          looks.length < LOOKS
            ? pickSkins(1, worn)[0]
            : looks.sort((a, b) => worn.filter(s => s === a).length - worn.filter(s => s === b).length)[0]
      b.push(this.w.addPlayer(nm, t, this.o.level, skin))
    }
  }
  /** Je krijgt het team van je voorkeur, tenzij daar al meer mensen in zitten */
  side(want: number) {
    const n = (t: number) => this.w.players.filter(p => p.bot < 0 && p.team === t).length
    return n(want) > n(1 - want) ? 1 - want : want
  }
  rows(): Row[] {
    return this.w.players.map(p => [p.id, p.name, p.team, p.bot, p.skin])
  }
  roster() {
    this.link?.send({ t: 'r', r: this.rows() })
  }
  msg(m: Record<string, unknown>, id: string) {
    if (m?.t === 'hey' && !this.q.has(id))
      this.link?.send({ t: 'host', v: VERSION, full: this.humans() >= HUMANS, map: this.w.col.data.id }, id)
    if (m?.t !== 'join' || this.q.has(id) || !this.link) return
    if (this.humans() >= HUMANS || m.v !== VERSION) {
      this.link.send({ t: 'full' }, id)
      return
    }
    if (this.w.players.length >= MAX) {
      const b = this.w.players.find(p => p.bot >= 0)
      if (b) this.w.removePlayer(b.id)
    }
    const p = this.w.addPlayer(clean(m.name), this.side(m.team === 1 ? 1 : 0), -1, skinOf(m.skin).id)
    this.q.set(id, { id: p.id, cmds: [], last: 0, seen: performance.now() })
    this.fill()
    this.link.send(
      { t: 'hi', id: p.id, r: this.rows(), md: this.w.modeId, min: this.w.mode.minutes, sc: this.w.mode.score, pr: this.w.projs },
      id
    )
    this.roster()
    this.onJoin(p.name)
  }
  step(c: Cmd): Ev[] {
    const w = this.w,
      me = w.get(this.me)
    if (me) me.cmd = c
    for (const [, q] of this.q) {
      const p = w.get(q.id)
      if (!p) continue
      let k = q.cmds.length > 5 ? 2 : 1
      while (k-- > 0) {
        const c = q.cmds.shift()
        if (c) {
          q.last = c.seq
          p.cmd = c
          if (k > 0) w.stepPlayer(p, c, 1 / 60)
        } else if (performance.now() - q.seen > 400) p.cmd = { ...p.cmd, mx: 0, mz: 0, btn: 0 }
      }
    }
    this.bots.step(1 / 60)
    w.step()
    const ev = w.events
    w.events = []
    if (this.link) {
      if (ev.length) {
        const s = ev.filter(e => e.e !== 'charge' && e.e !== 'land')
        if (s.length) {
          const m = { t: 'e', e: round(s) }
          for (const id of this.q.keys()) this.link.send(m, id)
        }
      }
      if (++this.n % 2 === 0) for (const [id, q] of this.q) this.link.fast(packSnap(w, w.get(q.id), q.last), id)
      if (this.n % 90 === 0)
        for (const [id, q] of this.q) {
          this.link
            .rtt(id)
            .then(r => {
              const p = w.get(q.id)
              this.rtt.set(q.id, r)
              if (p) p.ping = Math.min(300, r + 85)
            })
            .catch(() => {})
          if (performance.now() - q.seen > 12000) this.link.onLeave(id)
        }
      if (this.n % 180 === 0) this.link.send({ t: 'p', p: [...this.rtt].map(([a, b]) => [a, Math.round(b)]) })
    }
    return ev
  }
  close() {
    this.link?.send({ t: 'bye' })
    const l = this.link
    this.link = null
    setTimeout(() => l?.close(), 150)
  }
}
const round = (e: Ev[]) =>
  JSON.parse(JSON.stringify(e, (_, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v)))
export class ClientSession implements Session {
  w: World
  me = -1
  code: string
  online = true
  host = false
  ready = false
  rtt = new Map<number, number>()
  offset: V3 = [0, 0, 0]
  onGone = (_: string) => {}
  onReady = () => {}
  predictShot = true
  link: Link
  hostId = ''
  ev: Ev[] = []
  pend: Cmd[] = []
  snaps: Snap[] = []
  clock = 0
  lastSnap = 0
  o: Opts
  seq = 1
  closed = false
  t0 = performance.now()
  load: (map: string) => Promise<LevelData>
  /** level is de map die nu in beeld is; de host bepaalt welke het wordt en load haalt die op */
  constructor(level: LevelData, o: Opts, code: string, load: (map: string) => Promise<LevelData>) {
    this.o = o
    this.code = code
    this.load = load
    this.w = new World(level, 1)
    const L = (this.link = connect(code, e => this.gone('Verbinden lukt niet: ' + e)))
    L.onMsg = (m, id) => this.msg(m as Record<string, unknown>, id)
    L.onFast = (b, id) => {
      if (id === this.hostId) {
        const s = readSnap(b)
        if (s && s.time > this.lastSnap - 5) this.snap(s)
      }
    }
    L.onJoin = id => {
      if (!this.hostId) L.send({ t: 'hey' }, id)
    }
    L.onLeave = id => {
      if (id === this.hostId) this.gone('De host is gestopt. Het potje is voorbij.')
    }
  }
  gone(s: string) {
    if (this.closed) return
    this.close()
    this.onGone(s)
  }
  msg(m: Record<string, unknown>, id: string) {
    if (m.t === 'host') {
      if (this.hostId) return
      if (m.v !== VERSION) {
        this.gone('De host speelt een andere versie van het spel. Sluit het spel bij jullie allebei en open het opnieuw.')
        return
      }
      if (m.full) {
        this.gone('Dit potje zit vol.')
        return
      }
      this.hostId = id
      this.load(String(m.map)).then(
        l => {
          if (this.closed) return
          this.w = new World(l, 1)
          this.t0 = performance.now()
          this.link.send({ t: 'join', v: VERSION, name: this.o.name, team: this.o.team, skin: this.o.skin }, id)
        },
        () => this.gone('De map van dit potje kan niet worden geladen. Controleer je verbinding.')
      )
    }
    if (id !== this.hostId) return
    if (m.t === 'full') this.gone('Dit potje zit vol.')
    if (m.t === 'bye') this.gone('De host is gestopt. Het potje is voorbij.')
    if (m.t === 'hi') {
      this.me = m.id as number
      this.w.modeId = modeId(m.md)
      this.w.mode = { ...RULES.modes[this.w.modeId] }
      this.w.mode.minutes = m.min as number
      this.w.mode.score = m.sc as number
      this.rows(m.r as Row[])
      for (const q of m.pr as never[]) this.ev.push({ e: 'spawnProj', q })
      this.ready = true
      this.onReady()
    }
    if (m.t === 'r' && this.ready) this.rows(m.r as Row[])
    if (m.t === 'e' && this.ready) for (const e of m.e as Ev[]) this.ev.push(e)
    if (m.t === 'p') this.rtt = new Map(m.p as [number, number][])
  }
  rows(r: Row[]) {
    const w = this.w
    for (const [id, name, team, bot, skin] of r) {
      let p = w.get(id)
      if (!p) {
        p = w.addPlayer(name, team, bot)
        p.id = id
        p.alive = false
      }
      p.name = clean(name)
      p.team = team ? 1 : 0
      p.skin = skinOf(skin).id
      p.bot = bot
    }
    w.players = w.players.filter(p => r.some(x => x[0] === p.id))
    w.events = []
  }
  snap(s: Snap) {
    const w = this.w
    if (s.time <= this.lastSnap && s.time > this.lastSnap - 5) return
    this.lastSnap = s.time
    if (!this.clock || Math.abs(this.clock - s.time) > 0.4) this.clock = s.time
    else this.clock += (s.time - this.clock) * 0.06
    this.snaps.push(s)
    if (this.snaps.length > 24) this.snaps.shift()
    w.left = s.left
    w.ended = s.ended
    w.teams = s.teams
    w.items.forEach((x, i) => {
      x.wait = s.items & (1 << i) ? 0 : 1
    })
    for (const q of s.ps) {
      const p = w.get(q.id)
      if (!p) continue
      p.health = q.health
      p.armor = q.armor
      p.score = q.score
      p.deaths = q.deaths
      if (q.id !== this.me) {
        p.wep = q.wep
        p.protect = q.prot ? 1 : 0
        p.charge = q.charge ? 0.1 : 0
      } else p.alive = q.alive
    }
    const p = w.get(this.me),
      o = s.own
    if (!p || !o) return
    p.ammo = o.ammo
    p.has = o.has
    p.respawn = o.respawn
    p.charge = o.charge
    const mine = s.ps.find(q => q.id === this.me)
    if (mine && p.wep !== mine.wep && !this.pend.some(c => c.seq > s.ack - 30 && c.wep === p.wep && p.has[p.wep])) p.wep = mine.wep
    // voorspelling herstellen: begin bij de host en reken de nog onbevestigde invoer opnieuw
    this.pend = this.pend.filter(c => c.seq > s.ack)
    const old: V3 = [...p.body.pos]
    p.body = o.body
    if (p.alive) {
      const t = this.clock
      for (const c of this.pend) move(p.body, c, w.col, 1 / 60, p.wep === W.tether && c.wep === W.tether)
      void t
    }
    const d: V3 = [old[0] - p.body.pos[0], old[1] - p.body.pos[1], old[2] - p.body.pos[2]],
      l = Math.hypot(...d)
    if (l < 2.5) for (let i = 0; i < 3; i++) this.offset[i] += d[i]
    else this.offset = [0, 0, 0]
  }
  step(c: Cmd): Ev[] {
    const w = this.w
    if (!this.ready) {
      if (performance.now() - this.t0 > 30000) this.gone('Geen potje gevonden met deze code. Vraag de host of het spel openstaat.')
      const e = this.ev
      this.ev = []
      return e
    }
    this.clock += 1 / 60
    w.time = this.clock
    w.tick++
    w.col.setTime(this.clock)
    const p = w.get(this.me),
      k = quant({ ...c, seq: this.seq++ })
    this.pend.push(k)
    if (this.pend.length > 90) this.pend.shift()
    if (this.seq % 2 === 0) this.link.fast(packCmds(this.pend.slice(-5)), this.hostId)
    const loc: Ev[] = []
    if (p) {
      p.cmd = k
      p.yaw = k.yaw
      p.pitch = k.pitch
      p.hurtT += 1 / 60
      p.cool = Math.max(0, p.cool - 1 / 60)
      if (p.alive && w.ended <= 0) {
        const e = move(p.body, k, w.col, 1 / 60, p.wep === W.tether)
        if (e.jump) loc.push({ e: 'jump', p: p.id })
        if (e.dodge) loc.push({ e: 'dodge', p: p.id })
        if (e.land! > 7) loc.push({ e: 'land', p: p.id, v: e.land! })
        if (e.pad !== undefined) loc.push({ e: 'pad', p: p.id, i: e.pad })
        if (e.hook) loc.push({ e: 'hook', p: p.id, at: e.hook })
        if (e.unhook) loc.push({ e: 'unhook', p: p.id })
        if (k.wep !== p.wep && p.has[k.wep] && p.cool < 0.55) {
          p.last = p.wep
          p.wep = k.wep
          p.cool = Math.max(p.cool, 0.22)
        }
        this.predict(p, k, loc)
      }
    }
    // anderen: iets terug in de tijd, vloeiend tussen twee toestanden in
    const t = this.clock - 0.085,
      S = this.snaps
    let i = S.length - 1
    while (i > 0 && S[i].time > t) i--
    const a = S[i],
      b = S[Math.min(i + 1, S.length - 1)]
    if (a)
      for (const q of a.ps) {
        if (q.id === this.me) continue
        const p = w.get(q.id),
          r = b.ps.find(x => x.id === q.id) ?? q
        if (!p) continue
        const f = b.time > a.time ? Math.max(0, Math.min(1.5, (t - a.time) / (b.time - a.time))) : 0,
          jump = Math.hypot(r.pos[0] - q.pos[0], r.pos[1] - q.pos[1], r.pos[2] - q.pos[2]) > 3
        for (let j = 0; j < 3; j++) {
          p.body.pos[j] = jump ? r.pos[j] : lerp(q.pos[j], r.pos[j], f)
          p.body.vel[j] = lerp(q.vel[j], r.vel[j], Math.min(1, f))
        }
        p.yaw = q.yaw + wrap(r.yaw - q.yaw) * Math.min(1, f)
        p.pitch = lerp(q.pitch, r.pitch, Math.min(1, f))
        p.body.ground = q.ground
        p.alive = f > 0.5 ? r.alive : q.alive
      }
    if (S.length && performance.now() - this.t0 > 5000 && this.clock - this.lastSnap > 10) this.gone('De verbinding met de host is weg.')
    const skip = new Set(['jump', 'dodge', 'pad', 'hook']),
      e = [...loc, ...this.ev.filter(e => !('p' in e && e.p === this.me && (skip.has(e.e) || (e.e === 'shot' && !e.alt))))]
    this.ev = []
    for (const x of e)
      if (x.e === 'spawn' && x.p === this.me) {
        this.offset = [0, 0, 0]
      }
    return e
  }
  /** Laat eigen schoten meteen zien; de host bepaalt of ze raken */
  predict(p: Player, k: Cmd, out: Ev[]) {
    if (!(k.btn & BTN.fire) || p.cool > 0 || p.charge > 0) return
    const w = this.w
    if (p.ammo[p.wep] === 0) {
      w.best(p)
      return
    }
    w.events = []
    w.projs = []
    w.ghost = true
    w.shoot(p, WEAPONS[p.wep], WEAPONS[p.wep].fire, false)
    w.ghost = false
    for (const e of w.events) if (e.e === 'shot') out.push(e)
    w.events = []
    w.projs = []
  }
  close() {
    this.closed = true
    setTimeout(() => this.link.close(), 100)
  }
}
export type { Player }
