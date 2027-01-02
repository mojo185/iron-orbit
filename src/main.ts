import * as T from 'three'
import { Audio, type Flyer } from './audio/audio.ts'
import { type Frame, Input, padLabel } from './input/input.ts'
import { newCode } from './net/net.ts'
import { ClientSession, HostSession, type Opts, type Session, sharedNav } from './net/session.ts'
import { type Assets, loadAssets } from './render/assets.ts'
import { Pacer } from './render/pace.ts'
import { type FrameActor, type Quality, Stage } from './render/stage.ts'
import { type MapDef, mapOf } from './maps.ts'
import { save, settings as S } from './settings.ts'
import { Bots } from './sim/bots.ts'
import { Collider, type LevelData } from './sim/collide.ts'
import { type V3, clamp, dirOf, lerp, wrap } from './sim/math.ts'
import { BTN } from './sim/move.ts'
import { type Ev, K, type Player, RULES, W, WEAPONS, World, centerOf, eyeOf, rayBody } from './sim/world.ts'
import { pickSkins, skinOf } from './skins.ts'
import { TEAMS, Ui, esc } from './ui/ui.ts'

const DT = 1 / 60
const $ = (q: string) => document.querySelector(q) as HTMLElement
const canvas = $('#c') as HTMLCanvasElement,
  coarse = matchMedia('(pointer:coarse)').matches
const dev = new URLSearchParams(location.search)
// proefstand: ?map=skyhook begint op die map zonder het menu
if (dev.has('map')) S.map = mapOf(dev.get('map')).id

/** Kies een begin; de rekenresolutie past zich daarna vanzelf aan */
function quality(): Quality {
  if (S.quality !== 'auto') return ['laag', 'midden', 'hoog'].indexOf(S.quality) as Quality
  const cores = navigator.hardwareConcurrency || 4,
    mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 4
  return coarse ? (cores >= 8 && mem >= 6 ? 1 : 0) : cores >= 6 ? 2 : 1
}

type Prev = { p: V3; yaw: number; pitch: number }
class Game {
  r: T.WebGLRenderer
  stage!: Stage
  audio = new Audio()
  input = new Input($('#hud'))
  ui: Ui
  map: MapDef = mapOf(S.map)
  col = new Collider(this.map.level)
  A!: Assets
  /** Loopt er al een wissel, dan wint de laatste keuze */
  private swap = 0
  s: Session | null = null
  demo: { w: World; bots: Bots } | null = null
  prev = new Map<number, Prev>()
  acc = 0
  last = 0
  yaw = 0
  pitch = 0
  wep = 0
  btn = 0
  frameNo = 0
  paused = false
  boardOn = false
  ending = false
  wheelPick = -1
  wheelOpen = false
  stepY = 0
  eyeY = 0
  roll = 0
  fov = 0
  killer = -1
  deadT = 0
  deadEye: V3 = [0, 0, 0]
  footD = 0
  dyaw = 0
  dpitch = 0
  aim: { id: number; yaw: number; pitch: number } | null = null
  onTarget = false
  ticker: Worker | null = null
  installer: { prompt(): Promise<unknown> } | null = null
  wake: { release(): Promise<void> } | null = null
  pace = new Pacer({ max: coarse ? 60 : 240, onScale: k => this.stage?.setScale(k) })
  q: Quality

  constructor() {
    this.q = quality()
    this.r = new T.WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance'
    })
    this.r.toneMapping = T.NoToneMapping
    this.r.outputColorSpace = T.LinearSRGBColorSpace
    this.ui = new Ui(
      {
        play: () => this.host(false),
        bots: () => this.host(false),
        host: () => this.host(true),
        join: c => this.join(c),
        resume: () => this.resume(),
        quit: () => this.quit(),
        share: () => this.share(),
        changed: k => this.changed(k),
        install: null,
        speakers: say => {
          void this.audio.start().then(() => this.speakerTest(say))
        },
        click: () => this.audio.play('ui', 0.5)
      },
      this.input
    )
    const I = this.input,
      body = document.body
    body.dataset.mode = I.mode
    I.onMode = m => {
      body.dataset.mode = m
      if (m !== 'mouse' && document.pointerLockElement) document.exitPointerLock()
      this.hint()
    }
    I.onNav = a => {
      if (this.ui.screen) {
        void this.audio.start()
        this.ui.nav(a)
      }
    }
    I.onMenu = () => {
      if (this.s && !this.ui.screen) this.pause()
    }
    I.onPadGone = () => {
      if (this.s && !this.ui.screen) this.pause()
    }
    I.onBoard = on => {
      this.boardOn = on
    }
    I.onWeapon = k => this.pick(k)
    I.onWheel = (dir, open) => {
      const i = this.ui.wheel(open, dir, this.me)
      if (open) {
        if (i >= 0) this.wheelPick = i
      } else if (this.wheelOpen && this.wheelPick >= 0) this.pick(this.wheelPick)
      if (!open) this.wheelPick = -1
      this.wheelOpen = open
    }
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement && I.mode === 'mouse' && this.s?.ready && !this.ui.screen && !dev.has('test')) this.pause()
    })
    document.addEventListener('visibilitychange', () => this.hidden(document.hidden))
    addEventListener('resize', () => this.resize())
    addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200))
    addEventListener(
      'pointerdown',
      () => {
        void this.audio.start()
      },
      { capture: true }
    )
    addEventListener(
      'keydown',
      () => {
        void this.audio.start()
      },
      { capture: true }
    )
    addEventListener('beforeinstallprompt', e => {
      e.preventDefault()
      this.installer = e as never
      this.ui.act.install = () => {
        void this.installer?.prompt()
        this.ui.act.install = null
      }
      if (this.ui.screen === 'main') this.ui.show('main')
    })
    addEventListener('beforeunload', () => this.s?.close())
    canvas.addEventListener('webglcontextlost', e => {
      e.preventDefault()
      location.reload()
    })
  }
  get me(): Player | undefined {
    return this.s?.w.get(this.s.me)
  }
  async start() {
    const bar = $('#load .bar i'),
      probe = (t: number) => {
        if (this.last) return
        this.pace.vsync(t)
        requestAnimationFrame(probe)
      }
    requestAnimationFrame(probe)
    const A = await loadAssets(this.r, this.q > 1 ? 8 : this.q ? 4 : 2, f => {
      bar.style.transform = `scaleX(${f * 0.92})`
    })
    this.A = A
    const id = skinOf(S.skin).id,
      relay = A.skin('relay')
    this.stage = new Stage(this.r, A, this.col, this.q, id, await (id === 'relay' ? relay : A.skin(id)), await relay)
    const M = await A.map(this.map.id, !!this.map.level.crane)
    this.stage.setMap(M, this.map.level, this.map.look, this.col)
    this.stage.gore = S.gore
    this.audio.clear = (a, b) => this.col.clear(a, b)
    this.audio.maxFly = coarse ? 4 : 7
    void this.audio.fetch().catch(() => {})
    this.stage.onSplat = (p, k) => this.audio.play('splat', 0.25 * k, p)
    this.resize()
    this.attract()
    await this.warm()
    bar.style.transform = 'none'
    const code = (location.hash
      .slice(1)
      .toUpperCase()
      .match(/^[A-Z2-9]{5}$/) ?? [''])[0]
    if (dev.has('play')) this.host(false)
    else if (code) this.ui.show('link', code)
    else this.ui.show('main')
    this.last = performance.now()
    this.pace.reset(this.last)
    requestAnimationFrame(t => this.loop(t))
    $('#load').classList.add('off')
    setTimeout(() => $('#load').remove(), 500)
  }
  /** Teken alles één keer vooraf, zodat er tijdens het spel geen hapering is als iets voor het eerst verschijnt */
  async warm() {
    const st = this.stage,
      w = this.demo!.w
    this.frameStage(0, 1)
    for (const p of w.players.slice(0, 2)) {
      const c = centerOf(p)
      st.boom(c, [0, 1, 0], 2, false)
      st.hit(p.id, c, [1, 0, 0], 40)
    }
    st.viewModel(0.016, true, 0, 0, true, 0, 0, 0)
    await this.r.compileAsync(st.scene, st.cam)
    st.prewarm()
    st.viewModel(0.016, false, 0, 0, true, 0, 0, 0)
  }
  /** Haalt een map op en zet hem neer; het menu toont daarna een potje van bots op die map */
  async setMap(id: string): Promise<LevelData> {
    const d = mapOf(id),
      n = ++this.swap
    if (d !== this.map) {
      const M = await this.A.map(d.id, !!d.level.crane)
      if (n !== this.swap) throw new Error('andere map gekozen')
      this.clearStage()
      this.prev.clear()
      this.map = d
      this.col = new Collider(d.level)
      this.stage.setMap(M, d.level, d.look, this.col)
      this.lastHaz = []
      if (!this.s) this.attract()
    }
    return d.level
  }
  private lastHaz: number[] = []
  /** Waarschuwt voor een uitbarsting; die loopt op de klok, dus er gaat niets over de lijn */
  hazards() {
    this.map.level.hazards?.forEach((z, i) => {
      if (!z.every) return
      const k = this.col.hazard(z, this.col.time),
        o = this.lastHaz[i] ?? k
      this.lastHaz[i] = k
      if (k === o || this.demo) return
      if (k === 1) {
        this.ui.message('Uitbarsting in het midden')
        this.audio.play('warn', 0.7)
        this.audio.say('Eruption')
      } else if (k === 2) this.audio.play('boom', 1, [(z.b[0] + z.b[3]) / 2, 1, (z.b[2] + z.b[5]) / 2])
    })
  }
  // ---------- potje beginnen en stoppen
  attract() {
    const w = new World(this.map.level, 7, 60, 999)
    // alleen skins die er al zijn, plus een paar nieuwe; zo blijft de eerste download klein
    const have = [...this.stage.kits.keys()],
      look = have.length > 3 ? have.sort(() => Math.random() - 0.5).slice(0, 6) : [...have, ...pickSkins(4 - have.length, have)]
    for (let i = 0; i < 6; i++) w.addPlayer(RULES.botNames[i], i & 1, 2, look[i % look.length])
    w.events = []
    this.demo = { w, bots: new Bots(w, sharedNav(w)) }
    this.prev.clear()
  }
  opts(): Opts {
    return {
      name: S.name,
      team: S.team,
      skin: S.skin,
      mode: S.mode,
      level: S.level,
      bots: S.bots,
      minutes: S.minutes,
      score: S.mode === 'tdm' ? S.teamScore : S.score
    }
  }
  begin(s: Session) {
    this.clearStage()
    this.demo = null
    this.s = s
    this.prev.clear()
    this.acc = 0
    this.ending = false
    this.paused = false
    this.killer = -1
    this.wep = 0
    document.body.classList.add('play')
    s.onGone = why => {
      this.quit()
      this.ui.show('gone', why)
    }
    this.go()
  }
  async host(online: boolean) {
    clearTimeout(this.mapT)
    if (mapOf(S.map) !== this.map) {
      this.ui.busy(true)
      try {
        await this.setMap(S.map)
      } catch {
        this.ui.busy(false)
        this.ui.show('gone', 'De map kan niet worden geladen. Controleer je verbinding.')
        return
      }
      this.ui.busy(false)
    }
    const code = online ? newCode() : '',
      s = new HostSession(this.map.level, this.opts(), code)
    // eerst de skins van alle deelnemers klaarzetten; bij een trage verbinding komt de rest tijdens het spel
    this.ui.busy(true)
    await Promise.race([this.stage.need(s.w.players.map(p => p.skin)).catch(() => {}), new Promise(r => setTimeout(r, 8000))])
    this.ui.busy(false)
    this.begin(s)
    s.onJoin = n => {
      this.ui.message(n + ' doet mee')
      this.audio.play('spawn', 0.5)
    }
    if (online) {
      history.replaceState(null, '', '#' + code)
      this.ui.show('hosted', code)
    } else this.resume()
  }
  join(code: string) {
    const s = new ClientSession(this.map.level, this.opts(), code, id => this.setMap(id))
    this.begin(s)
    this.ui.show('wait', code)
    s.onReady = () => {
      history.replaceState(null, '', '#' + code)
      this.resume()
    }
  }
  clearStage() {
    for (const id of [...this.stage.actors.keys()]) this.stage.drop(id)
    for (const id of [...this.stage.projs.keys()]) this.stage.endProj(id)
    this.stage.hooks.clear()
    for (const g of [...this.stage.gibs]) this.stage.unGib(g)
  }
  resume() {
    this.paused = false
    this.ui.show('')
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    $('#hud').hidden = false
    this.go()
    this.hint()
  }
  pause() {
    this.ui.show('pause', this.s?.code ?? '')
    this.paused = !this.s?.online
    this.input.active = false
    this.boardOn = false
    if (document.pointerLockElement) document.exitPointerLock()
  }
  quit() {
    this.s?.close()
    this.s = null
    this.clearStage()
    document.body.classList.remove('play')
    $('#hud').hidden = true
    this.ui.board(null)
    this.input.active = false
    if (document.pointerLockElement) document.exitPointerLock()
    history.replaceState(null, '', location.pathname + location.search)
    this.attract()
    this.ui.show('main')
    void this.wake?.release().catch(() => {})
    this.wake = null
  }
  /** Volledig scherm, liggend en scherm wakker houden */
  go() {
    void this.audio.start()
    if (coarse) {
      const d = document.documentElement
      void (document.fullscreenElement ? Promise.resolve() : (d.requestFullscreen?.({ navigationUI: 'hide' }) ?? Promise.resolve()))
        .then(() => (screen.orientation as unknown as { lock?(s: string): Promise<void> }).lock?.('landscape'))
        .catch(() => {})
    } else if (this.input.mode === 'mouse' && !this.ui.screen) this.input.lock()
    const nav = navigator as unknown as { wakeLock?: { request(s: string): Promise<{ release(): Promise<void> }> } }
    void nav.wakeLock
      ?.request('screen')
      .then(w => {
        this.wake = w
      })
      .catch(() => {})
  }
  share() {
    const url = location.origin + location.pathname + '#' + this.s!.code
    const copy = () =>
      navigator.clipboard?.writeText(url).then(
        () => this.ui.message('Link gekopieerd'),
        () => {}
      )
    if (navigator.share)
      navigator.share({ title: 'IRON ORBIT', text: 'Doe mee met mijn potje. Code: ' + this.s!.code, url }).catch(e => {
        if ((e as Error).name !== 'AbortError') void copy()
      })
    else void copy()
    $('#hud').hidden = false
  }
  changed(k: string) {
    if (k === 'map') {
      clearTimeout(this.mapT)
      this.mapT = window.setTimeout(() => {
        if (!this.s) this.setMap(S.map).catch(() => {})
      }, 400)
    }
    if (k === 'gore') this.stage.gore = S.gore
    if (k === 'volume') this.audio.volume()
    if (k === 'speakers') this.audio.route()
    if (k === 'skin') this.stage.need([S.skin]).catch(() => {})
    if (k === 'quality') {
      this.stage.q = this.q = quality()
      this.stage.maxGibs = this.q > 1 ? 40 : this.q ? 18 : 12
      this.resize()
    }
    save()
  }
  private mapT = 0
  hint() {
    if (!this.s || S.warned) return
    const p = this.input.playstation,
      k = S.keys,
      L = (n: number) => padLabel(n, p)
    this.tip =
      this.input.mode === 'pad'
        ? `${L(k.fire)} vuur, ${L(k.alt)} tweede vuur, ${L(k.jump)} springen, ${L(k.dodge)} ontwijken, ${L(k.prev)} en ${L(k.next)} wapens`
        : this.input.mode === 'mouse'
          ? 'WASD lopen, spatie springen, shift ontwijken, linkermuis vuur, rechtermuis tweede vuur'
          : 'Links lopen, rechts vegen om te kijken. Tik op een wapen om te wisselen'
    this.tipT = 9
    S.warned = true
    save()
  }
  tip = ''
  tipT = 0
  /** De host blijft doorrekenen als zijn tabblad even weg is, anders staat het potje voor iedereen stil */
  hidden(h: boolean) {
    if (this.s && !this.s.online && h && !this.ui.screen) this.pause()
    if (!this.s?.online) {
      this.audio.suspend(h)
      return
    }
    if (h && !this.ticker) {
      this.ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),1000/60)'], { type: 'text/javascript' })))
      let t = performance.now()
      this.ticker.onmessage = () => {
        const n = performance.now()
        let k = Math.min(30, Math.floor((n - t) / (DT * 1000)))
        t += k * DT * 1000
        while (k-- > 0) this.tick(0)
      }
    } else if (!h) {
      this.ticker?.terminate()
      this.ticker = null
      this.last = performance.now()
    }
  }
  resize() {
    if (!this.stage) return
    const w = innerWidth,
      h = innerHeight,
      cap = [1.25, 1.75, 2][this.q],
      max = [1100, 1600, 2560][this.q]
    this.stage.resize(w, h, Math.min(devicePixelRatio, cap, max / Math.max(w, h)))
  }
  pick(k: number | 'next' | 'prev' | 'last') {
    const p = this.me
    if (!p?.alive) return
    const ok = (i: number) => p.has[i] && p.ammo[i] !== 0
    let i = this.wep
    if (typeof k === 'number') {
      if (p.has[k]) i = k
    } else if (k === 'last') {
      if (p.has[p.last]) i = p.last
    } else
      for (let n = 1; n < WEAPONS.length; n++) {
        const j = (this.wep + (k === 'next' ? n : -n) + WEAPONS.length * 2) % WEAPONS.length
        if (ok(j)) {
          i = j
          break
        }
      }
    if (i !== this.wep) {
      this.wep = i
      this.audio.play('swap', 0.5)
    } else if (typeof k === 'number' && !p.has[k]) this.audio.play('empty', 0.4)
  }
  // ---------- simulatie
  remember(w: World) {
    for (const p of w.players) {
      let o = this.prev.get(p.id)
      if (!o) this.prev.set(p.id, (o = { p: [0, 0, 0], yaw: 0, pitch: 0 }))
      o.p[0] = p.body.pos[0]
      o.p[1] = p.body.pos[1]
      o.p[2] = p.body.pos[2]
      o.yaw = p.yaw
      o.pitch = p.pitch
    }
  }
  tick(btn: number, mx = 0, mz = 0) {
    if (this.demo) {
      const d = this.demo
      this.remember(d.w)
      d.bots.step(DT)
      d.w.step()
      const e = d.w.events
      d.w.events = []
      for (const x of e) this.event(x, d.w, -1)
      return
    }
    const s = this.s
    if (!s) return
    this.remember(s.w)
    const before = s.w.get(s.me)?.wep ?? 0
    const ev = s.step({ seq: 0, mx, mz, yaw: this.yaw, pitch: this.pitch, btn, wep: this.wep })
    for (const e of ev) this.event(e, s.w, s.me)
    const p = s.w.get(s.me)
    if (p && p.wep !== before && p.wep !== this.wep) this.wep = p.wep
  }
  event(e: Ev, w: World, me: number) {
    const st = this.stage,
      a = this.audio,
      P = (i: number) => {
        const p = w.get(i)
        return p ? centerOf(p) : undefined
      },
      at = (i: number) => (i === me ? undefined : P(i)),
      quiet = this.demo ? 0.35 : 1,
      seen = !document.hidden
    switch (e.e) {
      case 'shot':
        if (seen) st.shot(e.p, e.p === me && !!this.me?.alive, e.w, e.alt, e.a, e.ends)
        a.play(
          e.alt ? (['orb', 'disc', , , 'fieldshot', , , , 'wave'][e.w] ?? WEAPONS[e.w].id) : WEAPONS[e.w].id,
          (e.p === me ? 0.8 : 1) * quiet,
          at(e.p),
          e.alt && e.w !== W.static ? 0.92 : 1
        )
        if (e.p !== me && e.ends.length && !this.demo) this.whiz(e.a, e.ends[0].p, e.w)
        if (e.p === me)
          this.input.rumble([0.12, 0.7, 0.6, 0.8, 0.15, 0.6, 0.1, 0.5, 1][e.w], 0.4, [45, 110, 110, 110, 45, 110, 60, 110, 260][e.w])
        break
      case 'spawnProj':
        st.addProj(e.q.id, e.q.kind, e.q.pos, e.q.vel)
        break
      case 'bounce':
        st.setProj(e.id, e.p, e.v)
        st.fx.sparks(e.p, [0, 1, 0], [1, 0.6, 0.3], 6)
        a.play(st.projs.get(e.id)?.kind === K.disc ? 'ric' : 'clunk', Math.min(1, 0.25 + Math.hypot(...e.v) / 18) * quiet, e.p)
        break
      case 'hover':
        st.setProj(e.id, e.p, [0, 0, 0], e.n)
        {
          const k = st.projs.get(e.id)?.kind
          a.play(
            k === K.field ? 'field' : k === K.crystal ? 'stick' : k === K.hole ? 'hole' : 'arm',
            (k === K.hole ? 1.2 : 0.5) * quiet,
            e.p
          )
        }
        break
      case 'hook':
        st.hooks.set(e.p, e.at)
        a.play('hook', 0.6 * quiet, at(e.p))
        break
      case 'unhook':
        st.hooks.delete(e.p)
        break
      case 'wave':
        if (seen) st.wave(e.at)
        // het geluid zelf komt al van het schot

        break
      case 'warn':
        if (!this.demo) {
          this.ui.message('Singularity over 10 seconden')
          a.play('warn', 0.8)
          a.say('Singularity in ten seconds')
        }
        break
      case 'itemBack':
        if (this.map.level.items[e.i].t === 'singularity') {
          const p = this.map.level.items[e.i].p as V3
          if (seen) st.fx.light([p[0], p[1] + 1, p[2]], [7, 4, 1.4], 12, 0.7)
          a.play('hole', 0.9 * quiet, p)
        }
        break
      case 'boom':
        if (st.endProj(e.id) === K.field) break
        if (seen) st.boom(e.p, e.n, e.w, e.alt)
        if (e.w === -2) a.play('split', quiet, e.p)
        if (e.w === W.cascade) a.play('fizz', 0.5 * quiet, e.p)
        else if (e.w >= 0) {
          a.play(e.w === W.singularity ? 'implode' : !e.w ? 'orbhit' : e.w === W.payload && e.alt ? 'boomS' : 'boom', quiet, e.p)
          if (e.w === W.geode) a.play('shatter', 0.8 * quiet, e.p)
          const m = this.me
          if (m && e.w) {
            const d = Math.hypot(e.p[0] - m.body.pos[0], e.p[2] - m.body.pos[2])
            if (d < 9) this.input.rumble(1 - d / 9, 0.5, 220)
          }
        }
        break
      case 'hurt': {
        const hit = w.get(e.p)
        if (hit?.alive)
          this.cry(hit, e.dmg >= 30 || (e.part === 'head' && e.dmg >= 15) || hit.health < 30 ? 'pijn' : 'au', e.p === me, !!e.z)
        if (seen && e.p !== me) {
          if (e.z) st.scald(e.at, e.z)
          else st.hit(e.p, e.at, e.dir, e.dmg)
        }
        if (e.by === me && e.p !== me) {
          const head = e.part === 'head'
          this.ui.hit(false, head)
          a.play('tick', head ? 0.8 : 0.5, undefined, (head ? 1.35 : 1) + Math.min(0.5, e.dmg / 120))
        }
        if (e.p === me) {
          st.hurt = Math.min(1, st.hurt + Math.min(0.25, e.dmg / 50) + e.dmg / 70)
          a.play('hurt', e.z ? 0.55 : 0.7)
          if (e.z) a.play(e.z === 'stroom' ? 'shock' : e.z === 'lift' || e.z === 'ventilator' ? 'clang' : 'sear', 0.9)
          // laag houden: vlak voor de ogen worden vonken grote vlekken
          if (e.z) st.scald([e.at[0], w.get(me)!.body.pos[1] + 0.25, e.at[2]], e.z)
          this.input.rumble(0.5, 0.6, 120)
          if (e.by !== me && e.by >= 0) this.ui.hurt(wrap(Math.atan2(e.dir[0], e.dir[2]) - this.yaw) * -1)
        }
        break
      }
      case 'kill': {
        const o = w.get(e.p),
          k = w.get(e.by)
        if (!o) break
        st.hooks.delete(e.p)
        // wie uiteenspat of zijn hoofd kwijt is, kan niet meer roepen
        if (!e.gib && !e.parts.includes('head')) this.cry(o, e.w === -1 && !e.z ? 'val' : 'dood', e.p === me)
        if (seen) {
          st.kill(e.p, e.gib, e.parts, e.dir, e.w, e.w)
          if (e.w >= 0 && S.gore !== 'uit') {
            a.play('splat', (e.gib ? 1.2 : 0.7) * quiet, at(e.p))
          }
        }
        if (this.demo) break
        this.ui.feed(w, k, o, e.w, me, e.z)
        if (e.by === me && e.p !== me) {
          this.ui.hit(true)
          a.play('kill', 0.8)
          this.input.rumble(0.8, 0.8, 160)
        }
        if (e.p === me) {
          this.killer = e.by
          this.deadT = 0
          this.deadEye = eyeOf(o)
          this.input.rumble(1, 1, 350)
        }
        break
      }
      case 'spawn':
        if (e.p === me) {
          this.yaw = e.yaw
          this.pitch = 0
          this.wep = 0
          this.killer = -1
          this.eyeY = 0
          a.play('spawn', 0.5)
        } else if (!this.demo) a.play('spawn', 0.4, e.at)
        this.prev.delete(e.p)
        st.hooks.delete(e.p)
        if (seen) {
          st.fx.light([e.at[0], e.at[1] + 1, e.at[2]], [1, 2, 4], 6, 0.4)
          st.fx.many(24, () =>
            st.fx.part(
              [e.at[0], e.at[1] + Math.random() * 1.8, e.at[2]],
              [(Math.random() - 0.5) * 3, 1 + Math.random() * 2, (Math.random() - 0.5) * 3],
              0.5,
              [0.4, 0.7, 1],
              2.5,
              0.025,
              0.005,
              0,
              2
            )
          )
        }
        break
      case 'item': {
        const it = this.map.level.items[e.i],
          wp = WEAPONS.findIndex(x => x.id === it.t),
          k = wp >= 0 ? 'weapon' : it.t === 'bigarmor' ? 'armor' : it.t
        a.play(k, e.p === me ? 0.8 : 0.5 * quiet, at(e.p))
        if (e.p === me) {
          this.note =
            wp >= 0
              ? WEAPONS[wp].name
              : ({ health: '+25 leven', mega: '+100 leven', armor: '+25 pantser', bigarmor: '+100 pantser' } as Record<string, string>)[
                  it.t
                ]
          this.noteT = 1.6
        }
        break
      }
      case 'jump':
        a.play('jump', 0.35 * quiet, at(e.p))
        break
      case 'dodge':
        a.play('dodge', 0.6 * quiet, at(e.p))
        break
      case 'land': {
        const ac = st.actors.get(e.p)
        if (ac) ac.land = Math.min(1, e.v / 16)
        a.play('land', Math.min(1, e.v / 14) * quiet, at(e.p))
        if (e.p === me) this.eyeY -= Math.min(0.32, e.v * 0.018)
        break
      }
      case 'pad':
        a.play('pad', 0.8 * quiet, at(e.p))
        break
      case 'charge':
        a.play('charge', 0.6 * quiet, at(e.p))
        break
      case 'say':
        if (!this.demo) this.announce(e.k, e.p, e.n ?? 0, w, me)
        break
      case 'end':
        if (!this.demo) {
          this.ending = true
          const p = w.get(e.by),
            T = e.team,
            won = T === undefined ? e.by === me : T === w.get(me)?.team
          a.play('horn', 0.8)
          a.say(won ? 'You win' : 'Match over')
          this.ui.message(
            T === -1 ? 'Gelijkspel' : T !== undefined ? `Team ${TEAMS[T].name} wint` : won ? 'Je hebt gewonnen' : (p?.name ?? '') + ' wint'
          )
        }
        break
      case 'start':
        this.ending = false
        a.say('Fight')
        this.clearStage()
        break
    }
  }
  note = ''
  noteT = 0
  announce(k: string, p: number, n: number, w: World, me: number) {
    const mine = p === me,
      who = w.get(p)?.name ?? ''
    if (k === 'minute') {
      this.ui.message('Nog één minuut')
      this.audio.say('One minute remaining')
    }
    if (k === 'first') {
      this.ui.message(mine ? 'Eerste uitschakeling' : who + ' heeft de eerste')
      this.audio.say('First blood')
    }
    if (k === 'multi' && mine) {
      const i = Math.min(n, 6) - 2
      this.ui.message(['Dubbele uitschakeling', 'Driedubbele uitschakeling', 'Vier op rij', 'Vijf op rij', 'Niet te stoppen'][i])
      this.audio.say(['Double kill', 'Triple kill', 'Quad kill', 'Overkill', 'Massacre'][i])
    }
    if (k === 'streak') {
      this.ui.message((mine ? 'Jij: ' : who + ': ') + n + ' zonder uitschakeling')
      if (mine) this.audio.say(n < 10 ? 'Killing spree' : n < 15 ? 'Rampage' : 'Unstoppable')
    }
  }
  // ---------- richthulp voor duimen
  assist(f: Frame, dt: number) {
    const p = this.me,
      w = this.s?.w
    this.onTarget = false
    this.input.slow = 1
    if (!p?.alive || !w) {
      this.aim = null
      return
    }
    const e = eyeOf(p),
      d = dirOf(this.yaw, this.pitch),
      R = WEAPONS[p.wep].range,
      wall = this.col.ray(e, [d[0] * R, d[1] * R, d[2] * R]).t * R
    let best: Player | null = null,
      bs = 1,
      by = 0,
      bp = 0
    for (const o of w.players) {
      if (o === p || !o.alive || w.friends(p, o)) continue
      const t = rayBody(e, d, o.body.pos)
      if (t >= 0 && t < wall) this.onTarget = true
      const c = centerOf(o),
        x = c[0] - e[0],
        y = c[1] + 0.15 - e[1],
        z = c[2] - e[2],
        l = Math.hypot(x, y, z)
      if (l > 55 || l < 1) continue
      const yw = Math.atan2(-x, -z),
        pt = Math.asin(y / l),
        dy = wrap(yw - this.yaw),
        dp = pt - this.pitch,
        sz = Math.atan(1.0 / l),
        m = Math.hypot(dy, dp * 0.6) / (sz * 1.5 + 0.035)
      if (m < bs && this.col.clear(e, c)) {
        bs = m
        best = o
        by = yw
        bp = pt
      }
    }
    if (S.assist && this.input.mode !== 'mouse' && best) {
      this.input.slow = lerp(0.5, 1, bs * bs)
      const a = this.aim,
        act = f.mx || f.mz || f.dyaw || f.dpitch || f.btn
      if (a && a.id === best.id && act) {
        const k = (1 - bs) * 0.55
        this.yaw += clamp(wrap(by - a.yaw), -2 * dt, 2 * dt) * k
        this.pitch += clamp(bp - a.pitch, -1.5 * dt, 1.5 * dt) * k * 0.8
      }
      this.aim = { id: best.id, yaw: by, pitch: bp }
    } else this.aim = null
  }
  // ---------- beeld
  loop(t: number) {
    requestAnimationFrame(t => this.loop(t))
    const dt = this.pace.tick(t)
    this.last = t
    if (!dt) return
    const c = performance.now()
    this.advance(dt)
    this.pace.cost(performance.now() - c)
    const g = this.stage.timer.read()
    if (g) this.pace.costGpu(g)
  }
  advance(dt: number) {
    const st = this.stage,
      I = this.input,
      play = !!this.s?.ready && !this.ui.screen
    I.active = play
    const f = I.frame(dt)
    this.dyaw = f.dyaw
    this.dpitch = f.dpitch
    if (play && this.me?.alive) {
      this.yaw = wrap(this.yaw + f.dyaw)
      this.pitch = clamp(this.pitch + f.dpitch, -1.5, 1.5)
    }
    this.assist(f, dt)
    let btn = f.btn
    if (S.autofire && this.onTarget && I.mode !== 'mouse') btn |= BTN.fire
    if (!this.paused) {
      this.acc += dt
      let n = 0
      while (this.acc >= DT && n++ < 7) {
        this.acc -= DT
        this.tick(btn, f.mx, f.mz)
      }
      if (n >= 7) this.acc = 0
    }
    this.frameStage(this.paused ? 0 : dt, this.acc / DT)
    st.render(this.paused ? 0 : dt)
    this.hudUpdate(dt)
    this.frameNo++
  }
  frameStage(dt: number, k: number) {
    const st = this.stage,
      w = (this.s ?? this.demo!).w,
      me = this.me,
      L: FrameActor[] = []
    this.col.setTime(Math.max(0, w.time - (1 - k) * DT))
    this.hazards()
    const off = this.s?.offset
    if (off) {
      const q = Math.exp(-dt * 12)
      off[0] *= q
      off[1] *= q
      off[2] *= q
    }
    const pos = (p: Player): V3 => {
      const o = this.prev.get(p.id),
        b = p.body.pos
      if (!o || Math.hypot(b[0] - o.p[0], b[1] - o.p[1], b[2] - o.p[2]) > 3) return [b[0], b[1], b[2]]
      return [lerp(o.p[0], b[0], k), lerp(o.p[1], b[1], k), lerp(o.p[2], b[2], k)]
    }
    for (const p of w.players) {
      const o = this.prev.get(p.id)
      L.push({
        id: p.id,
        team: w.mode.teams ? p.team : -1,
        skin: p.skin,
        pos: pos(p),
        yaw: o ? o.yaw + wrap(p.yaw - o.yaw) * k : p.yaw,
        pitch: p.pitch,
        vel: p.body.vel,
        ground: p.body.ground,
        wep: p.wep,
        alive: p.alive,
        health: p.health,
        protect: p.protect
      })
    }
    const tm = w.mode.teams && me ? me.team : -1
    if (me && (st.fp.skin !== me.skin || st.fp.team !== tm)) st.setSelf(me.skin, tm)
    const items = w.items.map(i => i.wait <= 0)
    let eye: V3,
      yaw = this.yaw,
      pitch = this.pitch,
      self = -1
    const vf = (h: number) => {
      const a = innerWidth / innerHeight,
        base = (2 * Math.atan((Math.tan((h * Math.PI) / 360) * 9) / 16) * 180) / Math.PI
      return a < 1 ? Math.min(100, base * 1.35) : base
    }
    let fov = vf(S.fov)
    const sp = me ? Math.hypot(me.body.vel[0], me.body.vel[2]) : 0
    if (this.demo || !me) {
      const t = st.time * 0.055
      eye = [-5 + Math.sin(t) * 9, 7.5 + Math.sin(t * 1.7) * 0.8, 1 + Math.cos(t * 0.8) * 3.2]
      yaw = Math.atan2(-(26 - eye[0]), -(Math.sin(t * 0.6) * 6 - 4 - eye[2]))
      pitch = -0.1
      fov = vf(82)
      st.hurt = st.low = 0
    } else if (me.alive) {
      const p = pos(me)
      if (off) {
        p[0] += off[0]
        p[1] += off[1]
        p[2] += off[2]
      }
      const dy = p[1] - this.stepY
      // alleen echte treden opvangen; op een helling loopt de camera gewoon mee, ook bij een langzamer beeld
      if (me.body.ground && Math.abs(dy) > 0.08 + sp * dt && Math.abs(dy) < 0.8) this.eyeY -= dy
      this.stepY = p[1]
      this.eyeY = clamp(this.eyeY * Math.exp(-dt * 13), -0.6, 0.6)
      eye = [p[0], p[1] + RULES.player.eye + this.eyeY, p[2]]
      self = me.id
      const side = me.body.vel[0] * Math.cos(yaw) - me.body.vel[2] * Math.sin(yaw)
      this.roll += (-side * 0.0022 - this.roll) * Math.min(1, dt * 9)
      this.fov += (Math.max(0, sp - 10) * 0.9 - this.fov) * Math.min(1, dt * 5)
      fov += this.fov
      if (me.body.ground && sp > 3) {
        this.footD += sp * dt
        if (this.footD > 2.6) {
          this.footD = 0
          this.audio.play('step', 0.3)
        }
      }
    } else {
      this.deadT += dt
      const e = 1 - Math.exp(-this.deadT * 3),
        k = w.get(this.killer),
        back: V3 = [Math.sin(this.yaw) * 2.6 * e, 1.1 * e, Math.cos(this.yaw) * 2.6 * e],
        h = this.col.ray(this.deadEye, back),
        r = Math.max(0, h.t - 0.08)
      eye = [this.deadEye[0] + back[0] * r, this.deadEye[1] + back[1] * r, this.deadEye[2] + back[2] * r]
      if (k && k !== me && k.alive && this.deadT > 0.7) {
        const c = centerOf(k),
          q = Math.min(1, dt * 4)
        this.yaw = wrap(this.yaw + wrap(Math.atan2(-(c[0] - eye[0]), -(c[2] - eye[2])) - this.yaw) * q)
        this.pitch = lerp(this.pitch, Math.atan2(c[1] - eye[1], Math.hypot(c[0] - eye[0], c[2] - eye[2])), q)
      } else if (this.deadT <= 0.7) this.pitch = lerp(this.pitch, -0.45, Math.min(1, dt * 5))
      yaw = this.yaw
      pitch = this.pitch
      this.roll *= 0.9
    }
    st.low = me?.alive && !this.demo ? clamp(1 - me.health / 30, 0, 1) : 0
    st.viewModel(
      dt,
      self >= 0 && !this.ending,
      me?.wep ?? 0,
      sp,
      me?.body.ground ?? true,
      this.dyaw,
      this.dpitch,
      me && me.charge > 0 ? 1 : 0
    )
    st.update(dt, L, self, eye, yaw, pitch, this.demo ? 0 : this.roll, items, fov)
    this.breathe(dt)
    this.audio.frame(eye, yaw, dt ? this.flyers() : [])
  }
  /** Wanneer elk personage weer mag roepen; zo ratelt het niet bij een snel wapen */
  private cryT = new Map<number, number>()
  private breathT = 0
  cry(p: Player, k: 'au' | 'pijn' | 'dood' | 'val', mine: boolean, slow = false) {
    const t = performance.now(),
      last = k === 'dood' || k === 'val',
      free = this.cryT.get(p.id) ?? 0
    if (!S.cries || (!last && t < free)) return
    // gewone kreten niet bij elke treffer, doodskreten altijd; schade van de map komt tot vijf keer per seconde
    this.cryT.set(p.id, t + (last ? 1200 : slow ? 1000 : k === 'pijn' ? 650 : 480) + Math.random() * 350)
    const [v, rate] = skinOf(p.skin).v,
      vol = (last ? 1 : k === 'pijn' ? 0.85 : 0.65) * (this.demo ? 0.3 : 1)
    this.audio.play(v + k, mine ? vol * 0.8 : vol, mine ? undefined : centerOf(p), rate)
  }
  /** Zware adem bij weinig leven */
  breathe(dt: number) {
    const p = this.me
    if (!S.cries || this.demo || this.paused || !p?.alive || p.health > 30) {
      this.breathT = 0.9
      return
    }
    this.breathT -= dt
    if (this.breathT > 0) return
    this.breathT = 1.7 + p.health / 40
    this.audio.play('adem', 1 - p.health / 60, undefined, skinOf(p.skin).v[1])
  }
  /** Wat er door de lucht vliegt of ligt te zoemen, met het geluid dat erbij hoort */
  flyers(): Flyer[] {
    const L: Flyer[] = [],
      q = this.demo ? 0.35 : 1
    for (const [id, o] of this.stage.projs) {
      const [k, vol] = ([
        ['plasma', 0.9],
        ['saw', 1],
        ['jet', 1.5],
        o.hover ? ['idle', 0.6] : ['jet', 1.4],
        ['plasma', 0.5],
        o.hover ? ['burn', 1] : ['plasma', 0.9],
        ['tumble', 0.8],
        ['tumble', 0.8],
        ['tumble', 0.5],
        ['tumble', 0.5],
        ['plasma', 1]
      ][o.kind] ?? ['', 0]) as [string, number]
      // stilliggende granaten, kristallen en het zwarte gat (dat heeft al een eigen geluid) zwijgen
      if (!k || (o.hover && o.kind !== K.mine && o.kind !== K.field)) continue
      L.push({ id, k, p: o.p, v: o.v, vol: vol * q })
    }
    return L
  }
  /** Een schot dat vlak langs je hoofd gaat */
  whiz(a: V3, b: V3, w: number) {
    if (w === W.tether || !this.me?.alive) return
    const e = this.audio.ear,
      d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2],
      t = ((e[0] - a[0]) * d[0] + (e[1] - a[1]) * d[1] + (e[2] - a[2]) * d[2]) / (l || 1)
    if (t < 0.05 || t > 0.98 || t * Math.sqrt(l) < 4) return
    const p: V3 = [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t],
      m = Math.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2])
    if (m < 2.5) this.audio.play('whiz', (w === W.static ? 0.6 : 1) * (1 - m / 4), p, w === W.longwave ? 0.7 : 1)
  }
  speakerTest(say: (t: string) => void) {
    const a = this.audio
    say(a.out === '5.1' ? 'Dit toestel geeft 5.1 door' : a.out === 'kop' ? 'Rondom op koptelefoon' : 'Dit toestel geeft stereo door')
    setTimeout(() => a.test(say), 1100)
    setTimeout(() => say('Luidsprekers testen'), 6000)
  }
  private meterT = 0
  private meterS = ''
  /** Twee keer per seconde: beelden per seconde, traagste beeld, schermfrequentie en rekenresolutie */
  meter() {
    if (this.last - this.meterT > 500) {
      const p = this.pace.stats()
      this.meterT = this.last
      this.meterS = `${Math.round(p.fps)} fps, traagste ${Math.round(p.slow)} ms, scherm ${Math.round(p.hz)} Hz, ${Math.round(this.stage.scale * 100)}%`
    }
    return this.meterS
  }
  hudUpdate(dt: number) {
    const s = this.s,
      ui = this.ui
    if (!s) return
    const me = this.me
    ui.hud(s.w, me, this.onTarget)
    this.noteT -= dt
    this.tipT -= dt
    let sub = ''
    if (me && !me.alive && s.ready && !this.ending) {
      const k = s.w.get(this.killer),
        key =
          this.input.mode === 'pad' ? padLabel(S.keys.fire, this.input.playstation) : this.input.mode === 'mouse' ? 'klik' : 'de vuurknop'
      sub =
        (k && k !== me ? `Uitgeschakeld door <b>${esc(k.name)}</b><br>` : '') +
        (me.respawn > 0 ? `Terug in ${Math.ceil(me.respawn)}` : `Druk op ${key} om verder te gaan`)
    } else if (this.noteT > 0) sub = `<b>${this.note}</b>`
    else if (this.tipT > 0) sub = this.tip
    ui.sub(this.wheelOpen ? '' : sub)
    const show = (this.boardOn || this.ending) && !ui.screen
    ui.board(
      show ? s.w : null,
      s.me,
      this.ending ? 'Einduitslag' : '',
      this.ending ? `Volgend potje over ${Math.max(0, Math.ceil(s.w.ended))}` : '',
      s.rtt
    )
    const ping = s.online && !s.host ? s.rtt.get(s.me) : undefined
    ui.net(dev.has('fps') ? this.meter() : ping && ping > 180 ? `Trage verbinding: ${ping} ms` : '')
  }
}
const g = new Game()
if (dev.has('test')) (globalThis as { game?: Game }).game = g
g.start().catch(e => {
  console.error(e)
  const p = $('#load p')
  if (p) p.textContent = 'Laden is mislukt. Controleer je verbinding en probeer opnieuw. (' + String((e as Error).message ?? e) + ')'
})
if ('serviceWorker' in navigator && import.meta.env.PROD)
  addEventListener('load', () => {
    setTimeout(() => navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {}), 1500)
    // niet bij databesparing of een mobiele verbinding: dan komt een map pas binnen als je hem kiest
    const net = (navigator as { connection?: { saveData?: boolean; type?: string } }).connection
    if (!net?.saveData && net?.type !== 'cellular')
      setTimeout(() => navigator.serviceWorker.ready.then(r => r.active?.postMessage('maps')).catch(() => {}), 20000)
  })
