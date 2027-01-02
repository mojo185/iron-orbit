// De spelwereld: wapens, schade, spullen en score. Kent geen beeld, geluid of netwerk; meldt alles via events
import R from './rules.json' with { type: 'json' }
import { type V3, Rng, add, sub, mul, mad, dot, len, dist, norm, cross, clamp, dirOf } from './math.ts'
import { Collider, newHit, type Hazard, type LevelData } from './collide.ts'
import { BTN, type Body, type Cmd, HULL, move, newBody } from './move.ts'
export { R as RULES }
export type ModeId = keyof typeof R.modes
export const modeId = (m: unknown): ModeId => (m === 'tdm' ? 'tdm' : 'ffa')
/** Wat in de map zelf iemand raakte */
export type Harm = Hazard['t'] | 'lift'
export type Part = 'head' | 'torso' | 'armL' | 'armR' | 'legL' | 'legR'
export const PARTS: Part[] = ['head', 'torso', 'armL', 'armR', 'legL', 'legR']
export type Fire = {
  kind: string
  damage: number
  interval: number
  spread?: number
  pellets?: number
  knock?: number
  proj?: string
  speed?: number
  radius?: number
  splash?: number
  charge?: number
  bounces?: number
  hover?: number
  life?: number
  wall?: number
  /** Munitie per schot, aantal brokstukken, meeste tegelijk, trekkracht */
  use?: number
  pieces?: number
  max?: number
  pull?: number
}
export type Weapon = {
  id: string
  name: string
  color: string
  ammo: number
  maxAmmo: number
  range: number
  hit: { head: number; torso: number; arm: number; leg: number }
  fire: Fire
  alt: Fire
}
export const WEAPONS = R.weapons as unknown as Weapon[]
/** Hoeveel een rechtstreekse treffer telt: hoofd meer, armen en benen minder */
export const hitFactor = (w: number, p: Part) => {
  const k = WEAPONS[w].hit
  return p === 'head' ? k.head : p === 'torso' ? k.torso : p[0] === 'a' ? k.arm : k.leg
}
export const PROJ = ['orb', 'disc', 'rocket', 'mine', 'plasma', 'field', 'grenade', 'cluster', 'shrapnel', 'crystal', 'hole']
export const K = { orb: 0, disc: 1, rocket: 2, mine: 3, plasma: 4, field: 5, grenade: 6, cluster: 7, shrapnel: 8, crystal: 9, hole: 10 }
/** Zwaartekracht per soort projectiel */
export const FALL = [0, 0, 0, 0, 0, 16, 18, 18, 18, 7, 0]
export const W = { static: 0, shard: 1, comet: 2, longwave: 3, cascade: 4, payload: 5, tether: 6, geode: 7, singularity: 8 }
/** Wapens die een lichaam uiteen kunnen blazen */
const BLAST = [W.comet, W.payload, W.geode]
/** Volgorde waarin een beter wapen vanzelf in de hand komt */
const RANK = [0, 4, 8, 6, 5, 7, 3, 2, 9]
export type Player = {
  id: number
  name: string
  /** 0 is rood, 1 is blauw; telt alleen in een teamspel */
  team: number
  skin: string
  bot: number
  body: Body
  yaw: number
  pitch: number
  health: number
  armor: number
  alive: boolean
  respawn: number
  protect: number
  ammo: number[]
  has: boolean[]
  wep: number
  last: number
  cool: number
  charge: number
  fireHeld: boolean
  altHeld: boolean
  score: number
  deaths: number
  streak: number
  multi: number
  multiT: number
  ping: number
  cmd: Cmd
  hurtT: number
  /** Laatste aanvaller; krijgt het punt als je daarna uit de arena valt */
  lastBy: number
  hist: number[]
}
export type Proj = { id: number; kind: number; owner: number; pos: V3; vel: V3; t: number; bounces: number; alt: boolean; wep: number }
export type Item = { t: string; p: V3; wait: number }
export type Ev =
  | { e: 'shot'; p: number; w: number; alt: boolean; a: V3; ends: { p: V3; n: V3; hit: number }[] }
  | { e: 'spawnProj'; q: Proj }
  | { e: 'bounce'; id: number; p: V3; v: V3 }
  | { e: 'hover'; id: number; p: V3; n?: V3 }
  | { e: 'boom'; id: number; p: V3; w: number; alt: boolean; n: V3 }
  | { e: 'hurt'; p: number; by: number; dmg: number; at: V3; dir: V3; part: Part; z?: Harm }
  | { e: 'kill'; p: number; by: number; w: number; part: Part; dir: V3; gib: boolean; parts: Part[]; at: V3; z?: Harm }
  | { e: 'spawn'; p: number; at: V3; yaw: number }
  | { e: 'item'; i: number; p: number }
  | { e: 'itemBack'; i: number }
  | { e: 'jump' | 'dodge' | 'charge'; p: number }
  | { e: 'land'; p: number; v: number }
  | { e: 'pad'; p: number; i: number }
  | { e: 'hook'; p: number; at: V3 }
  | { e: 'unhook'; p: number }
  | { e: 'wave'; p: number; at: V3 }
  | { e: 'warn'; i: number }
  | { e: 'say'; k: string; p: number; n?: number }
  | { e: 'end'; by: number; team?: number }
  | { e: 'start' }
const h = newHit(),
  h2 = newHit(),
  EYE = R.player.eye,
  G = R.move.gravity
export const eyeOf = (p: { body: Body }): V3 => [p.body.pos[0], p.body.pos[1] + EYE, p.body.pos[2]]
export const centerOf = (p: { body: Body }): V3 => [p.body.pos[0], p.body.pos[1] + 1, p.body.pos[2]]
export const muzzleOf = (p: Player): V3 => {
  const e = eyeOf(p),
    r: V3 = [Math.cos(p.yaw), 0, -Math.sin(p.yaw)]
  return add(mad(e, r, 0.16), [0, -0.14, 0])
}
export const emptyCmd = (): Cmd => ({ seq: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, btn: 0, wep: 0 })
const itemRule = (t: string) => (R.items as Record<string, { respawn: number; first?: number; warn?: number }>)[t]
const firstWait = (t: string) => itemRule(t)?.first ?? 0
export class World {
  col: Collider
  time = 0
  tick = 0
  players: Player[] = []
  projs: Proj[] = []
  items: Item[]
  events: Ev[] = []
  rng: Rng
  nextId = 1
  ended = 0
  left: number
  first = false
  warned = false
  mode: { name: string; teams: boolean; score: number; minutes: number } = R.modes.ffa
  modeId: ModeId = 'ffa'
  /** Punten van rood en blauw */
  teams: [number, number] = [0, 0]
  ghost = false
  /** Zwaartekracht ten opzichte van gewoon */
  fall = 1
  constructor(level: LevelData, seed = 1, minutes?: number, score?: number, mode: ModeId = 'ffa') {
    this.col = new Collider(level)
    this.rng = new Rng(seed)
    this.fall = this.col.g / G
    const m = R.modes[mode]
    this.modeId = mode
    this.mode = { ...m, minutes: minutes ?? m.minutes, score: score ?? m.score }
    this.left = this.mode.minutes * 60
    this.items = level.items.map(i => ({ t: i.t, p: [i.p[0], i.p[1], i.p[2]] as V3, wait: firstWait(i.t) }))
  }
  /** Teamgenoten; in een vrij gevecht is iedereen een tegenstander */
  friends(a: Player, b: Player) {
    return a !== b && this.mode.teams && a.team === b.team
  }
  addPlayer(name: string, team: number, bot = -1, skin = 'apex'): Player {
    let id = 0
    while (this.players.some(p => p.id === id)) id++
    const p: Player = {
      id,
      name,
      team,
      skin,
      bot,
      body: newBody(),
      yaw: 0,
      pitch: 0,
      health: 0,
      armor: 0,
      alive: false,
      respawn: 0,
      protect: 0,
      ammo: WEAPONS.map(() => 0),
      has: WEAPONS.map(() => false),
      wep: 0,
      last: 0,
      cool: 0,
      charge: 0,
      fireHeld: false,
      altHeld: false,
      score: 0,
      deaths: 0,
      streak: 0,
      multi: 0,
      multiT: 0,
      ping: 0,
      cmd: emptyCmd(),
      hurtT: 9,
      lastBy: -1,
      hist: []
    }
    this.players.push(p)
    this.spawn(p)
    return p
  }
  removePlayer(id: number) {
    this.players = this.players.filter(p => p.id !== id)
    this.projs = this.projs.filter(q => q.owner !== id)
  }
  get(id: number) {
    return this.players.find(p => p.id === id)
  }
  spawn(p: Player) {
    let best = -1,
      bs = this.col.data.spawns[0]
    for (const s of this.col.data.spawns) {
      let d = 40
      for (const o of this.players)
        if (o !== p && o.alive) {
          let q = Math.hypot(o.body.pos[0] - s[0], o.body.pos[1] - s[1], o.body.pos[2] - s[2])
          if (q < 2) q = -50
          else if (this.friends(p, o)) continue
          else if (this.col.clear(eyeOf(o), [s[0], s[1] + 1.4, s[2]])) q *= 0.6
          d = Math.min(d, q)
        }
      d += this.rng.next() * 8
      if ((best < 0 && bs === this.col.data.spawns[0]) || d > best) {
        best = d
        bs = s
      }
    }
    p.body = newBody()
    p.body.pos = [bs[0], bs[1] + 0.05, bs[2]]
    p.yaw = bs[3]
    p.pitch = 0
    p.health = R.player.health
    p.armor = 0
    p.alive = true
    p.protect = R.player.spawnProtect
    p.ammo = WEAPONS.map(w => (w.ammo < 0 ? -1 : 0))
    p.has = WEAPONS.map((_, i) => i === 0)
    p.wep = p.last = 0
    p.cool = 0
    p.lastBy = -1
    p.charge = 0
    p.hist = []
    p.cmd = { ...p.cmd, yaw: p.yaw, pitch: 0, btn: 0, wep: 0 }
    this.events.push({ e: 'spawn', p: p.id, at: [...p.body.pos], yaw: p.yaw })
  }
  /** Eén vaste stap van 1/60 s; per speler minstens één opdracht */
  step(dt = 1 / R.tickRate) {
    this.time += dt
    this.tick++
    this.col.setTime(this.time)
    if (this.ended > 0) {
      this.ended -= dt
      if (this.ended <= 0) this.restart()
    } else {
      this.left -= dt
      if (!this.warned && this.left < 60 && this.mode.minutes > 1) {
        this.warned = true
        this.events.push({ e: 'say', k: 'minute', p: -1 })
      }
      if (this.left <= 0) this.finish()
    }
    for (const p of this.players) this.stepPlayer(p, p.cmd, dt)
    for (const q of [...this.projs]) this.stepProj(q, dt)
    this.stepItems(dt)
  }
  restart() {
    this.ended = 0
    this.left = this.mode.minutes * 60
    this.first = this.warned = false
    this.teams = [0, 0]
    this.projs = []
    for (const i of this.items) i.wait = firstWait(i.t)
    for (const p of this.players) {
      p.score = p.deaths = p.streak = 0
      p.alive = false
    }
    for (const p of this.players) this.spawn(p)
    this.events.push({ e: 'start' })
  }
  finish() {
    if (this.ended > 0) return
    this.ended = 10
    const w = [...this.players].sort((a, b) => b.score - a.score || a.deaths - b.deaths)[0]
    if (this.mode.teams) {
      const [r, b] = this.teams
      this.events.push({ e: 'end', by: -1, team: r === b ? -1 : r > b ? 0 : 1 })
    } else this.events.push({ e: 'end', by: w ? w.id : -1 })
  }
  stepPlayer(p: Player, c: Cmd, dt: number) {
    p.hurtT += dt
    p.cool = Math.max(0, p.cool - dt)
    p.protect = Math.max(0, p.protect - dt)
    if (p.multiT > 0) p.multiT -= dt
    if (!p.alive) {
      p.respawn -= dt
      if (this.ended <= 0 && p.respawn <= 0 && (p.bot >= 0 || c.btn & (BTN.fire | BTN.jump) || p.respawn < -3)) this.spawn(p)
      return
    }
    if (this.ended > 0) c = { ...c, mx: 0, mz: 0, btn: 0 }
    p.yaw = c.yaw
    p.pitch = clamp(c.pitch, -1.5, 1.5)
    const ev = move(p.body, c, this.col, dt, p.wep === W.tether)
    if (ev.jump) this.events.push({ e: 'jump', p: p.id })
    if (ev.dodge) this.events.push({ e: 'dodge', p: p.id })
    if (ev.land! > 7) this.events.push({ e: 'land', p: p.id, v: ev.land! })
    if (ev.pad !== undefined) this.events.push({ e: 'pad', p: p.id, i: ev.pad })
    if (ev.crush && this.ended <= 0 && this.scorch(p, 60, 'lift', true)) return
    if (ev.hook) this.events.push({ e: 'hook', p: p.id, at: ev.hook })
    if (ev.unhook) this.events.push({ e: 'unhook', p: p.id })
    p.hist.push(this.tick, p.body.pos[0], p.body.pos[1], p.body.pos[2])
    if (p.hist.length > 4 * 24) p.hist.splice(0, 4)
    if (p.body.pos[1] < this.col.data.killY) {
      this.kill(p, p.hurtT < 4 && p.lastBy >= 0 ? p.lastBy : p.id, -1, 'torso', [0, -1, 0], false, [])
      return
    }
    if (this.col.data.hazards && this.tick % 12 === p.id % 12 && this.burn(p)) return
    if (c.wep !== p.wep && p.has[c.wep] && p.charge <= 0 && p.cool < 0.55) {
      p.last = p.wep
      p.wep = c.wep
      p.cool = Math.max(p.cool, 0.22)
    }
    const fire = (c.btn & BTN.fire) !== 0,
      alt = (c.btn & BTN.alt) !== 0,
      w = WEAPONS[p.wep]
    if (p.charge > 0) {
      p.charge -= dt
      if (p.charge <= 0) {
        p.charge = 0
        this.shoot(p, w, w.alt, true)
      }
    } else if (alt && w.alt.proj === 'mine' && !p.altHeld && this.projs.some(q => q.owner === p.id && q.kind === 3)) {
      for (const q of this.projs.filter(q => q.owner === p.id && q.kind === 3)) this.explode(q, [0, 1, 0])
      p.cool = Math.max(p.cool, 0.35)
    } else if (alt && w.alt.kind === 'detonate') {
      if (!p.altHeld) {
        for (const q of this.projs.filter(q => q.owner === p.id && q.kind === K.crystal)) this.explode(q, [0, 1, 0])
        p.cool = Math.max(p.cool, w.alt.interval)
      }
    } else if (p.cool <= 0 && (fire || (alt && w.alt.kind !== 'hook' && (w.alt.proj !== 'mine' || !p.altHeld)))) {
      if (p.ammo[p.wep] === 0) {
        this.best(p)
      } else if (!fire && w.alt.charge) {
        p.charge = w.alt.charge
        p.cool = w.alt.interval
        this.events.push({ e: 'charge', p: p.id })
      } else this.shoot(p, w, fire ? w.fire : w.alt, !fire)
    }
    p.fireHeld = fire
    p.altHeld = alt
    this.pickup(p)
  }
  /** Alles in de map wat gevaarlijk is: vijf keer per seconde schade */
  burn(p: Player): boolean {
    if (this.ended > 0 || p.protect > 0) return false
    for (const z of this.col.data.hazards!)
      if (this.col.inside(z, p.body.pos) && this.col.hazard(z, this.time) === 2)
        if (this.scorch(p, z.dps / 5, z.t, z.t === 'uitbarsting' || z.t === 'ventilator')) return true
    return false
  }
  /** Schade door de map zelf; waar als de speler eraan doodgaat */
  private scorch(p: Player, dmg: number, z: Harm, gib: boolean): boolean {
    const b = p.body.pos,
      high = z === 'ventilator' || z === 'stroom' || z === 'lift',
      part: Part = high ? 'head' : z === 'gloed' || z === 'straling' ? 'torso' : 'legL',
      // wie erin geduwd is, telt voor de duwer; daarom blijft de laatste treffer staan
      by = p.hurtT < 4 && p.lastBy >= 0 ? p.lastBy : p.id,
      ab = Math.min(p.armor, dmg * R.player.armorAbsorb)
    p.armor -= ab
    p.health -= dmg - ab
    const at: V3 = [b[0], b[1] + (high ? 1.75 : part === 'torso' ? 1.1 : 0.3), b[2]]
    this.events.push({ e: 'hurt', p: p.id, by: -1, dmg: Math.round(dmg), at, dir: [0, high ? -1 : 1, 0], part, z })
    if (p.health > 0) return false
    this.kill(p, by, -2, part, [0, 1, 0], gib, [], z)
    return true
  }
  best(p: Player) {
    for (const i of WEAPONS.map((_, i) => i).sort((a, b) => (RANK[b] % 9) - (RANK[a] % 9)))
      if (p.has[i] && p.ammo[i] !== 0) {
        p.last = p.wep
        p.wep = i
        p.cool = 0.25
        return
      }
  }
  shoot(p: Player, w: Weapon, f: Fire, alt: boolean) {
    const wi = WEAPONS.indexOf(w)
    if (p.ammo[wi] > 0) p.ammo[wi] = Math.max(0, p.ammo[wi] - (f.use ?? 1))
    p.cool = Math.max(p.cool, f.interval)
    p.protect = 0
    const eye = eyeOf(p),
      d = dirOf(p.yaw, p.pitch),
      mz = muzzleOf(p)
    if (f.kind === 'projectile') {
      // startpunt iets naast het oog, maar nooit in een muur; mikt op wat onder het vizier ligt
      const aimT = this.col.ray(eye, mul(d, 60), h).t * 60,
        aim = mad(eye, d, Math.max(aimT, 6)),
        m = this.col.clear(eye, mad(mz, d, 0.5)) ? mad(mz, d, 0.4) : eye,
        v = mul(norm(sub(aim, m)), f.speed!)
      const q: Proj = {
        id: this.nextId++,
        kind: PROJ.indexOf(f.proj!),
        owner: p.id,
        pos: m,
        vel: v,
        t: 0,
        bounces: f.bounces ?? 0,
        alt,
        wep: wi
      }
      if (FALL[q.kind]) q.vel[1] += 2.2 * this.fall
      this.launch(q)
      if (f.max && !this.ghost) {
        const own = this.projs.filter(x => x.owner === p.id && x.kind === q.kind)
        if (own.length > f.max) this.explode(own[0], [0, 1, 0])
      }
      this.events.push({ e: 'shot', p: p.id, w: wi, alt, a: m, ends: [] })
      return
    }
    if (f.kind === 'wave') {
      this.events.push({ e: 'shot', p: p.id, w: wi, alt, a: mz, ends: [] })
      this.wave(p, f)
      return
    }
    const ends: { p: V3; n: V3; hit: number }[] = [],
      dmg = new Map<Player, { n: number; k: number; at: V3; part: Part }>(),
      right = norm(cross(d, [0, 1, 0])),
      up = cross(right, d),
      n = f.pellets ?? 1
    for (let i = 0; i < n; i++) {
      let dir = d
      if (f.spread) {
        const a = this.rng.next() * 6.2832,
          r = Math.tan((f.spread * Math.PI) / 180) * Math.sqrt(n > 1 ? (i + 0.5) / n : this.rng.next())
        dir = norm(add(d, add(mul(right, Math.cos(a) * r), mul(up, Math.sin(a) * r))))
      }
      let r = this.trace(eye, dir, w.range, p, p.ping),
        from = eye
      if (r.player) {
        const o = dmg.get(r.player),
          k = hitFactor(wi, r.part)
        if (o) {
          // elke scherf telt voor de plek die hij raakt
          o.n++
          o.k += k
        } else dmg.set(r.player, { n: 1, k, at: r.p, part: r.part })
      } else if (f.kind === 'pierce' && r.wall) {
        // één dunne muur doorboren
        for (let s = 0.15; s <= f.wall!; s += 0.15) {
          const q = mad(r.p, dir, s)
          if (!this.col.sweep(q, [0, 0, 0], [0.02, 0.02, 0.02], h2).inside) {
            ends.push({ p: r.p, n: r.n, hit: -1 })
            from = q
            r = this.trace(q, dir, w.range, p, p.ping)
            if (r.player) dmg.set(r.player, { n: 1, k: hitFactor(wi, r.part), at: r.p, part: r.part })
            break
          }
        }
      }
      void from
      ends.push({ p: r.p, n: r.n, hit: r.player ? r.player.id : -1 })
    }
    this.events.push({ e: 'shot', p: p.id, w: wi, alt, a: mz, ends })
    for (const [o, q] of dmg) {
      const vol = q.n > 5
      this.damage(o, p, f.damage * q.k, d, (f.knock ?? 0) * q.n, wi, q.at, q.part, vol)
    }
  }
  launch(q: Proj) {
    this.projs.push(q)
    this.events.push({ e: 'spawnProj', q: { ...q, pos: [...q.pos], vel: [...q.vel] } })
  }
  /** Drukgolf: duwt iedereen weg en doet zelf geen schade; wie daardoor valt telt voor de schutter */
  wave(p: Player, f: Fire) {
    const c = centerOf(p)
    this.events.push({ e: 'wave', p: p.id, at: c })
    if (this.ghost) return
    for (const o of this.players) {
      if (o === p || !o.alive || o.protect > 0 || this.friends(p, o)) continue
      const t = centerOf(o),
        l = dist(c, t)
      if (l > f.radius! || !this.col.clear(c, t)) continue
      const k = f.knock! * (1 - (l / f.radius!) * 0.55),
        d = norm(sub(t, c))
      o.body.vel = [o.body.vel[0] + d[0] * k, Math.max(o.body.vel[1], 0) + Math.max(d[1] * k, 7), o.body.vel[2] + d[2] * k]
      o.body.ground = false
      o.body.coyote = 0
      o.body.hookT = Math.min(o.body.hookT, 0)
      o.lastBy = p.id
      o.hurtT = 0
    }
  }
  /** Straal tegen muren en spelers; lag > 0 zet doelen terug naar waar de schutter ze zag */
  trace(a: V3, d: V3, range: number, self: Player | null, lag = 0): { p: V3; n: V3; player: Player | null; part: Part; wall: boolean } {
    const r = this.col.ray(a, mul(d, range), h)
    let t = r.t * range,
      who: Player | null = null
    const wall = r.t < 1,
      n: V3 = wall ? [...r.n] : [0, 0, 0]
    let base: V3 = [0, 0, 0]
    const back = Math.min(20, Math.round((lag / 1000) * 60))
    for (const o of this.players) {
      if (o === self || !o.alive) continue
      let q = o.body.pos
      if (back > 1 && o.hist.length > back * 4) {
        const i = o.hist.length - back * 4
        q = [o.hist[i + 1], o.hist[i + 2], o.hist[i + 3]]
      }
      const k = rayBody(a, d, q)
      if (k >= 0 && k < t) {
        t = k
        who = o
        base = q
      }
    }
    const p = mad(a, d, t)
    return { p, n: who ? mul(d, -1) : n, player: who, part: who ? partAt(p, base, who.yaw, d) : 'torso', wall: wall && !who }
  }
  damage(o: Player, by: Player | null, dmg: number, dir: V3, knock: number, w: number, at: V3, part: Part, gibby = false) {
    if (!o.alive || this.ended > 0 || this.ghost) return
    const self = o === by
    if (by && this.friends(o, by)) return
    dmg *= self ? R.selfDamage : 1
    if (o.protect > 0 && !self) return
    const b = o.body
    if (knock) {
      b.vel = mad(b.vel, dir, knock)
      if (knock > 3 && b.vel[1] > 1.5) {
        b.ground = false
        b.coyote = 0
      }
    }
    const ab = Math.min(o.armor, dmg * R.player.armorAbsorb)
    o.armor -= ab
    o.health -= dmg - ab
    o.hurtT = 0
    if (by && !self) o.lastBy = by.id
    this.events.push({ e: 'hurt', p: o.id, by: by ? by.id : -1, dmg: Math.round(dmg), at, dir, part })
    if (o.health <= 0) {
      const gib = -o.health > R.gibOverkill || w === W.singularity || w === W.tether || (gibby && o.health < -8 && BLAST.includes(w))
      this.kill(o, by ? by.id : -1, w, part, dir, gib, this.severed(w, part, -o.health, gibby))
    }
  }
  /** Welke lichaamsdelen gaan eraf: afhankelijk van wapen, geraakt deel en overschot */
  severed(w: number, part: Part, over: number, close: boolean): Part[] {
    const limbs: Part[] = ['armL', 'armR', 'legL', 'legR'],
      out = new Set<Part>()
    if (w === W.shard) {
      if (part !== 'torso') out.add(part)
      if (close) {
        out.add(this.rng.pick(limbs))
        if (over > 15) out.add(this.rng.pick(limbs))
      } else if (part === 'torso' && over > 10) out.add(this.rng.pick(limbs))
    } else if (BLAST.includes(w)) {
      out.add(this.rng.pick(limbs))
      if (over > 12) out.add(this.rng.pick(limbs))
    } else if (w === W.longwave || w === W.cascade) out.add(part === 'torso' ? this.rng.pick(limbs) : part)
    else if (w === 0 && over > 20 && part !== 'torso') out.add(part)
    return [...out]
  }
  kill(o: Player, by: number, w: number, part: Part, dir: V3, gib: boolean, parts: Part[], z?: Harm) {
    o.alive = false
    o.health = Math.min(0, o.health)
    o.deaths++
    o.respawn = R.player.respawn
    o.charge = 0
    o.streak = 0
    this.events.push({ e: 'kill', p: o.id, by, w, part, dir, gib, parts, at: [...o.body.pos], z })
    const k = this.get(by)
    if (!k || k === o) {
      o.score--
      if (this.mode.teams) this.teams[o.team]--
    } else {
      k.score++
      if (this.mode.teams) this.teams[k.team]++
      k.streak++
      k.multi = k.multiT > 0 ? k.multi + 1 : 1
      k.multiT = 4
      if (!this.first) {
        this.first = true
        this.events.push({ e: 'say', k: 'first', p: k.id })
      } else if (k.multi > 1) this.events.push({ e: 'say', k: 'multi', p: k.id, n: k.multi })
      else if (k.streak % 5 === 0) this.events.push({ e: 'say', k: 'streak', p: k.id, n: k.streak })
      if ((this.mode.teams ? this.teams[k.team] : k.score) >= this.mode.score) this.finish()
    }
  }
  stepProj(q: Proj, dt: number) {
    const w = WEAPONS[q.wep],
      f = q.alt ? w.alt : w.fire
    q.t += dt
    if (q.kind === 3 && q.t > f.hover!) {
      if (len(q.vel) > 0) {
        q.vel = [0, 0, 0]
        this.events.push({ e: 'hover', id: q.id, p: [...q.pos] })
      }
      if (q.t > f.life!) this.explode(q, [0, 1, 0])
      return
    }
    const owner = this.get(q.owner) ?? null
    if (q.kind >= K.field && !len(q.vel) && q.kind < K.grenade) return this.stepField(q, f, owner, dt)
    if (q.kind === K.crystal && !len(q.vel)) return this.stepCrystal(q, f)
    if (q.kind === K.hole && !len(q.vel)) return this.stepHole(q, f, owner, dt)
    if (q.kind >= K.grenade && q.kind <= K.shrapnel && q.t > f.life!) {
      if (q.kind === K.cluster) this.split(q, f)
      else this.explode(q, [0, 1, 0])
      return
    }
    if (q.kind === K.hole && q.t > 1.6) return this.stick(q)
    if (q.t > 6) {
      this.gone(q)
      return
    }
    if (!len(q.vel)) return
    q.vel[1] -= FALL[q.kind] * this.fall * dt
    const sp = len(q.vel)
    const d = mul(q.vel, 1 / sp)
    let go = sp * dt
    for (let it = 0; it < 3 && go > 0; it++) {
      const r = this.trace(q.pos, d, go, q.t < 0.25 || q.kind !== 1 ? owner : null)
      if (r.player) {
        if (q.kind === 1) {
          const wasDir = d
          this.damage(r.player, owner, f.damage * hitFactor(q.wep, r.part), wasDir, f.knock!, q.wep, r.p, r.part, false)
          this.gone(q, r.p)
          return
        }
        q.pos = r.p
        if (q.kind === K.field) this.drop(q, r.player.body.pos)
        else if (q.kind === K.cluster) this.split(q, f)
        else if (q.kind === K.hole) this.stick(q)
        else this.explode(q, r.n, r.player, r.part)
        return
      }
      q.pos = r.p
      if (!r.wall) return
      if (q.kind === 1 && q.bounces > 0) {
        q.bounces--
        const k = 2 * dot(q.vel, r.n)
        q.vel = mad(q.vel, r.n, -k)
        q.pos = mad(q.pos, r.n, 0.03)
        this.events.push({ e: 'bounce', id: q.id, p: [...q.pos], v: [...q.vel] })
        return
      }
      if (q.kind === 1) {
        this.gone(q)
        return
      }
      if (q.kind === 3) {
        q.pos = mad(q.pos, r.n, 0.15)
        q.t = f.hover!
        return
      }
      if (q.kind === K.field) return this.drop(q, mad(q.pos, r.n, 0.2))
      if (q.kind === K.crystal) {
        q.pos = mad(q.pos, r.n, 0.04)
        q.vel = [...r.n]
        return this.stick(q, r.n)
      }
      if (q.kind === K.hole) {
        q.pos = mad(q.pos, r.n, 0.9)
        return this.stick(q)
      }
      if (q.kind >= K.grenade) {
        const vn = dot(q.vel, r.n)
        // stuiteren met verlies; te traag op een vloer betekent blijven liggen
        q.vel = mul(mad(q.vel, r.n, -1.48 * vn), 0.78)
        q.pos = mad(q.pos, r.n, 0.09)
        if (r.n[1] > 0.6 && len(q.vel) < 2.2) q.vel = [0, 0, 0]
        this.events.push({ e: 'bounce', id: q.id, p: [...q.pos], v: [...q.vel] })
        return
      }
      q.pos = mad(q.pos, r.n, 0.05)
      this.explode(q, r.n)
      return
    }
  }
  /** Projectiel komt tot rust en begint aan zijn tweede leven (veld, kristal of zwart gat) */
  stick(q: Proj, n?: V3) {
    q.vel = [0, 0, 0]
    q.t = 0
    this.events.push({ e: 'hover', id: q.id, p: [...q.pos], ...(n ? { n: [...n] as V3 } : {}) })
  }
  /** Plasmaveld: zakt naar de vloer onder de inslag */
  drop(q: Proj, at: V3) {
    const g = this.col.ray([at[0], at[1] + 0.3, at[2]], [0, -14, 0], h2)
    if (g.t >= 1) return this.gone(q)
    q.pos = [at[0], at[1] + 0.3 - 14 * g.t + 0.05, at[2]]
    this.stick(q)
  }
  stepField(q: Proj, f: Fire, owner: Player | null, dt: number) {
    if (q.t > f.life!) return this.gone(q)
    // vier keer per seconde schade, zodat er niet elke stap een bericht de lijn op gaat
    if (Math.floor(q.t * 4) === Math.floor((q.t - dt) * 4)) return
    for (const o of [...this.players]) {
      const p = o.body.pos
      if (!o.alive || Math.hypot(p[0] - q.pos[0], p[2] - q.pos[2]) > f.radius! + 0.3 || p[1] - q.pos[1] > 1.3 || q.pos[1] - p[1] > 1)
        continue
      this.damage(o, owner, f.damage / 4, [0, 1, 0], 0, q.wep, [p[0], p[1] + 0.4, p[2]], this.rng.next() < 0.5 ? 'legL' : 'legR')
    }
  }
  stepCrystal(q: Proj, f: Fire) {
    if (q.t > f.life!) return this.explode(q, [0, 1, 0])
    if (q.t < 0.4 || (this.tick + q.id) % 3) return
    const own = this.get(q.owner)
    for (const o of this.players)
      if (
        o.alive &&
        o.id !== q.owner &&
        !(own && this.friends(own, o)) &&
        o.protect <= 0 &&
        dist(centerOf(o), q.pos) < 2.2 &&
        this.col.clear(q.pos, centerOf(o))
      )
        return this.explode(q, [0, 1, 0])
  }
  /** Zwart gat: trekt iedereen naar het midden en klapt daarna dicht */
  stepHole(q: Proj, f: Fire, owner: Player | null, dt: number) {
    if (q.t > f.life!) return this.explode(q, [0, 1, 0])
    for (const o of this.players) {
      if (!o.alive || o.protect > 0 || (owner && this.friends(owner, o))) continue
      const c = centerOf(o),
        l = dist(c, q.pos)
      if (l > f.radius! || l < 0.3 || !this.col.clear(q.pos, c)) continue
      const k = f.pull! * (1.15 - (l / f.radius!) * 0.55) * (o === owner ? 0.5 : 1) * dt,
        d = mul(sub(q.pos, c), 1 / l),
        v = o.body.vel
      for (let i = 0; i < 3; i++) v[i] = clamp(v[i] + d[i] * k, -13, 13)
      if (o.body.ground && o !== owner) {
        v[1] = Math.max(v[1], 2.4)
        o.body.ground = false
      }
      o.body.hookT = Math.min(o.body.hookT, 0)
      if (o !== owner && owner) {
        o.lastBy = owner.id
        o.hurtT = Math.min(o.hurtT, 0.5)
      }
    }
  }
  /** Splintergranaat valt uiteen */
  split(q: Proj, f: Fire) {
    this.projs = this.projs.filter(x => x !== q)
    this.events.push({ e: 'boom', id: q.id, p: [...q.pos], w: -2, alt: true, n: [0, 1, 0] })
    const a0 = this.rng.next() * 6.283
    for (let i = 0; i < f.pieces!; i++) {
      const a = a0 + (i / f.pieces!) * 6.283,
        s = 5 + this.rng.next() * 2.5
      this.launch({
        id: this.nextId++,
        kind: K.shrapnel,
        owner: q.owner,
        pos: mad(q.pos, [0, 1, 0], 0.1),
        vel: [Math.cos(a) * s + q.vel[0] * 0.25, 5 + this.rng.next() * 2, Math.sin(a) * s + q.vel[2] * 0.25],
        t: this.rng.next() * 0.3,
        bounces: 0,
        alt: true,
        wep: q.wep
      })
    }
  }
  gone(q: Proj, p: V3 = q.pos) {
    this.projs = this.projs.filter(x => x !== q)
    this.events.push({ e: 'boom', id: q.id, p: [...p], w: -1, alt: q.alt, n: [0, 1, 0] })
  }
  explode(q: Proj, n: V3, direct?: Player, part?: Part) {
    if (!this.projs.includes(q)) return
    this.projs = this.projs.filter(x => x !== q)
    const w = WEAPONS[q.wep],
      f = q.alt ? w.alt : w.fire,
      owner = this.get(q.owner) ?? null
    this.events.push({ e: 'boom', id: q.id, p: [...q.pos], w: q.wep, alt: q.alt, n })
    if (direct) {
      const d = norm(add(norm(sub(centerOf(direct), q.pos)), [0, 0.35, 0]))
      this.damage(direct, owner, f.damage * hitFactor(q.wep, part!), d, f.knock!, q.wep, q.pos, part!, true)
    }
    const rad = f.radius!
    if (!rad) return
    for (const o of [...this.players]) {
      if (o === direct || !o.alive) continue
      const c = centerOf(o),
        near: V3 = [
          clamp(q.pos[0], c[0] - 0.4, c[0] + 0.4),
          clamp(q.pos[1], o.body.pos[1], o.body.pos[1] + 1.8),
          clamp(q.pos[2], c[2] - 0.4, c[2] + 0.4)
        ],
        ds = dist(near, q.pos)
      if (ds > rad) continue
      if (!this.col.clear(q.pos, c) && !this.col.clear(q.pos, eyeOf(o))) continue
      const k = q.kind === K.hole ? Math.min(1, 1.45 * (1 - ds / rad)) : 1 - ds / rad,
        self = o === owner
      let dir = sub(c, q.pos)
      if (self) dir = [dir[0] * 0.8, Math.max(dir[1], 0.8), dir[2] * 0.8]
      dir = norm(add(norm(dir), [0, self ? 0.15 : 0.3, 0]))
      this.damage(
        o,
        owner,
        f.splash! * k,
        dir,
        f.knock! * (self ? 1.08 : 1) * Math.sqrt(k),
        q.wep,
        near,
        this.rng.pick(['armL', 'armR', 'legL', 'legR'] as Part[]),
        ds < 1
      )
    }
  }
  pickup(p: Player) {
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i]
      if (it.wait > 0) continue
      const d = it.p,
        b = p.body.pos
      if (Math.abs(b[0] - d[0]) > 1.05 || Math.abs(b[2] - d[2]) > 1.05 || b[1] - d[1] > 1.4 || d[1] - b[1] > 1.6) continue
      if (this.take(p, it)) {
        it.wait = itemRule(it.t).respawn
        this.events.push({ e: 'item', i, p: p.id })
      }
    }
  }
  take(p: Player, it: Item): boolean {
    const I = R.items
    if (it.t === 'health') {
      if (p.health >= I.health.max) return false
      p.health = Math.min(I.health.max, p.health + I.health.amount)
      return true
    }
    if (it.t === 'mega') {
      if (p.health >= I.mega.max) return false
      p.health = Math.min(I.mega.max, p.health + I.mega.amount)
      return true
    }
    if (it.t === 'armor' || it.t === 'bigarmor') {
      if (p.armor >= R.player.maxArmor) return false
      p.armor = Math.min(R.player.maxArmor, p.armor + I[it.t].amount)
      return true
    }
    const w = WEAPONS.findIndex(x => x.id === it.t)
    if (p.has[w] && p.ammo[w] >= WEAPONS[w].maxAmmo) return false
    const had = p.has[w]
    p.has[w] = true
    p.ammo[w] = Math.min(WEAPONS[w].maxAmmo, p.ammo[w] + WEAPONS[w].ammo)
    if (!had && RANK[p.wep] < RANK[w] && p.charge <= 0) {
      p.last = p.wep
      p.wep = w
      p.cool = Math.max(p.cool, 0.22)
    }
    return true
  }
  stepItems(dt: number) {
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i]
      if (it.wait > 0) {
        const wr = itemRule(it.t).warn
        if (wr && it.wait > wr && it.wait - dt <= wr) this.events.push({ e: 'warn', i })
        it.wait -= dt
        if (it.wait <= 0) {
          it.wait = 0
          this.events.push({ e: 'itemBack', i })
        }
      }
    }
  }
}
/** Trefvak: staande cilinder, voor beide facties gelijk */
export function rayBody(a: V3, d: V3, pos: V3): number {
  const r = 0.46,
    H = R.player.height + 0.05,
    ox = a[0] - pos[0],
    oz = a[2] - pos[2],
    A = d[0] * d[0] + d[2] * d[2],
    B = ox * d[0] + oz * d[2],
    C = ox * ox + oz * oz - r * r
  let t0 = 0,
    t1 = 1e9
  if (A < 1e-8) {
    if (C > 0) return -1
  } else {
    const D = B * B - A * C
    if (D < 0) return -1
    const s = Math.sqrt(D)
    t0 = (-B - s) / A
    t1 = (-B + s) / A
  }
  if (Math.abs(d[1]) < 1e-8) {
    if (a[1] < pos[1] || a[1] > pos[1] + H) return -1
  } else {
    let y0 = (pos[1] - a[1]) / d[1],
      y1 = (pos[1] + H - a[1]) / d[1]
    if (y0 > y1) [y0, y1] = [y1, y0]
    t0 = Math.max(t0, y0)
    t1 = Math.min(t1, y1)
  }
  if (t1 < Math.max(t0, 0)) return -1
  return Math.max(t0, 0)
}
export function partAt(p: V3, base: V3, yaw: number, d: V3): Part {
  const y = p[1] - base[1],
    c = Math.cos(yaw),
    s = Math.sin(yaw),
    q = mad(p, d, 0.46),
    x = (q[0] - base[0]) * c - (q[2] - base[2]) * s
  if (y > 1.52) return Math.abs(x) < 0.24 ? 'head' : x > 0 ? 'armR' : 'armL'
  if (y > 0.92) return Math.abs(x) > 0.2 ? (x > 0 ? 'armR' : 'armL') : 'torso'
  return x > 0 ? 'legR' : 'legL'
}
export { HULL, G }
