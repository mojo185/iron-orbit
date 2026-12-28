// Invoer: aanraken, controller en muis+toetsenbord. Het laatst gebruikte apparaat bepaalt wat er op het scherm staat
import { BTN } from '../sim/move.ts'
import { type PadAct, save, settings } from '../settings.ts'
export type Mode = 'touch' | 'pad' | 'mouse'
export type Frame = { mx: number; mz: number; dyaw: number; dpitch: number; btn: number }
type Stick = { id: number; ox: number; oy: number; x: number; y: number }
export class Input {
  mode: Mode
  active = false
  onMode: (m: Mode) => void = () => {}
  onWeapon: (k: number | 'next' | 'prev' | 'last') => void = () => {}
  onMenu: () => void = () => {}
  onBoard: (on: boolean) => void = () => {}
  onWheel: (dir: number | null, open: boolean) => void = () => {}
  onNav: (a: 'up' | 'down' | 'left' | 'right' | 'ok' | 'back') => void = () => {}
  onPadGone: () => void = () => {}
  keys = new Set<string>()
  mouseBtn = 0
  look = { x: 0, y: 0 }
  stick: Stick | null = null
  looks = new Map<number, { x: number; y: number; btn: number }>()
  held = 0
  prev: boolean[] = []
  padName = ''
  wheel = false
  navT = 0
  navD = ''
  capture: ((b: number) => void) | null = null
  slow = 1
  root: HTMLElement
  knob: HTMLElement
  base: HTMLElement
  padAt = 0
  lookV = 0
  constructor(root: HTMLElement) {
    this.root = root
    this.knob = root.querySelector('#knob')!
    this.base = root.querySelector('#stick')!
    this.mode = matchMedia('(pointer:coarse)').matches ? 'touch' : 'mouse'
    addEventListener('keydown', e => {
      if ((e.target as HTMLElement).tagName === 'INPUT' && (e.target as HTMLInputElement).type === 'text') return
      if (this.active) {
        if (['Tab', 'Space', 'AltLeft', 'F1'].includes(e.code) || e.code.startsWith('Arrow')) e.preventDefault()
        this.setMode('mouse')
        if (e.repeat) return
        // op plaats van de toets, dus ook goed op een AZERTY-toetsenbord
        const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)
        if (n) this.onWeapon(+n[1] - 1)
        if (e.code === 'KeyQ') this.onWeapon('last')
        if (e.code === 'Tab') this.onBoard(true)
        if (e.code === 'Escape' || e.code === 'KeyP') this.onMenu()
      }
      this.keys.add(e.code)
    })
    addEventListener('keyup', e => {
      this.keys.delete(e.code)
      if (e.code === 'Tab') this.onBoard(false)
    })
    addEventListener('blur', () => {
      this.keys.clear()
      this.mouseBtn = 0
      this.held = 0
      this.stick = null
      this.looks.clear()
    })
    addEventListener('mousemove', e => {
      if (document.pointerLockElement) {
        this.look.x += e.movementX
        this.look.y += e.movementY
        this.setMode('mouse')
      }
    })
    addEventListener('mousedown', e => {
      if (!this.active || e.target instanceof HTMLButtonElement) return
      if (this.mode !== 'touch' || !matchMedia('(pointer:coarse)').matches) {
        if (!document.pointerLockElement) {
          this.lock()
          return
        }
        this.mouseBtn |= e.button === 0 ? BTN.fire : e.button === 2 ? BTN.alt : 0
      }
    })
    addEventListener('mouseup', e => {
      this.mouseBtn &= ~(e.button === 0 ? BTN.fire : e.button === 2 ? BTN.alt : 0)
    })
    addEventListener('contextmenu', e => e.preventDefault())
    addEventListener(
      'wheel',
      e => {
        if (this.active) this.onWeapon(e.deltaY > 0 ? 'next' : 'prev')
      },
      { passive: true }
    )
    addEventListener('gamepadconnected', e => {
      this.padName = e.gamepad.id
    })
    addEventListener('gamepaddisconnected', () => {
      this.padName = ''
      if (this.mode === 'pad') {
        this.setMode(matchMedia('(pointer:coarse)').matches ? 'touch' : 'mouse')
        this.onPadGone()
      }
    })
    const T = root.querySelector('#touch') as HTMLElement
    addEventListener(
      'touchstart',
      e => {
        this.setMode('touch')
        void e
      },
      { passive: true, capture: true }
    )
    T.addEventListener(
      'touchstart',
      e => {
        e.preventDefault()
        for (const t of e.changedTouches) {
          const b = (t.target as HTMLElement).closest('[data-b]') as HTMLElement | null,
            k = b ? BTN[b.dataset.b as keyof typeof BTN] : 0
          if (b) b.classList.add('on')
          if (!b && t.clientX < innerWidth * 0.42 && !this.stick) {
            this.stick = { id: t.identifier, ox: t.clientX, oy: t.clientY, x: 0, y: 0 }
            this.draw()
          } else {
            this.looks.set(t.identifier, { x: t.clientX, y: t.clientY, btn: k })
            this.held |= k
          }
        }
      },
      { passive: false }
    )
    T.addEventListener(
      'touchmove',
      e => {
        e.preventDefault()
        for (const t of e.changedTouches) {
          if (this.stick?.id === t.identifier) {
            const s = this.stick,
              R = 58
            let x = t.clientX - s.ox,
              y = t.clientY - s.oy
            const l = Math.hypot(x, y)
            if (l > R * 1.25) {
              const k = 1 - (R * 1.25) / l
              s.ox += x * k
              s.oy += y * k
              x = t.clientX - s.ox
              y = t.clientY - s.oy
            }
            s.x = Math.max(-1, Math.min(1, x / R))
            s.y = Math.max(-1, Math.min(1, y / R))
            this.draw()
          }
          const q = this.looks.get(t.identifier)
          if (q) {
            const k = (640 / Math.min(innerWidth, innerHeight * 2)) * 1.35
            this.look.x += (t.clientX - q.x) * k
            this.look.y += (t.clientY - q.y) * k
            q.x = t.clientX
            q.y = t.clientY
          }
        }
      },
      { passive: false }
    )
    const end = (e: TouchEvent) => {
      for (const t of e.changedTouches) {
        if (this.stick?.id === t.identifier) {
          this.stick = null
          this.draw()
        }
        const q = this.looks.get(t.identifier)
        if (q) {
          this.looks.delete(t.identifier)
          this.held = 0
          for (const o of this.looks.values()) this.held |= o.btn
          T.querySelectorAll('[data-b]').forEach(b =>
            b.classList.toggle('on', !!(this.held & BTN[(b as HTMLElement).dataset.b as keyof typeof BTN]))
          )
        }
      }
    }
    T.addEventListener('touchend', end)
    T.addEventListener('touchcancel', end)
  }
  lock() {
    const c = document.querySelector('canvas')!
    try {
      const p = c.requestPointerLock({ unadjustedMovement: true } as never) as unknown as Promise<void> | undefined
      p?.catch?.(() => c.requestPointerLock())
    } catch {
      /* niet mogelijk op telefoon */
    }
  }
  draw() {
    const s = this.stick
    this.base.classList.toggle('on', !!s)
    if (s) {
      this.base.style.transform = `translate(${s.ox}px,${s.oy}px) translate(-50%,-50%)`
      this.knob.style.transform = `translate(${s.x * 42}px,${s.y * 42}px)`
    } else {
      this.base.style.transform = ''
      this.knob.style.transform = ''
    }
  }
  setMode(m: Mode) {
    if (m === this.mode) return
    if (m === 'touch' && performance.now() - this.padAt < 250) return
    this.mode = m
    this.stick = null
    this.held = 0
    this.looks.clear()
    this.draw()
    this.onMode(m)
  }
  pads(): Gamepad | null {
    let b: Gamepad | null = null
    for (const p of navigator.getGamepads?.() ?? []) if (p?.connected && p.buttons.length >= 10 && (!b || p.timestamp > b.timestamp)) b = p
    return b
  }
  rumble(s: number, w: number, ms: number) {
    if (!settings.rumble) return
    if (this.mode === 'pad') {
      const p = this.pads() as (Gamepad & { vibrationActuator?: { playEffect(t: string, o: object): Promise<unknown> } }) | null
      p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: s, weakMagnitude: w })?.catch?.(() => {})
    } else if (this.mode === 'touch' && s > 0.5) navigator.vibrate?.(Math.min(40, ms / 3))
  }
  /** Eén keer per beeld: geeft beweging, kijkdraai en knoppen terug */
  frame(dt: number): Frame {
    const f: Frame = { mx: 0, mz: 0, dyaw: 0, dpitch: 0, btn: 0 },
      p = this.pads()
    if (p) this.pad(p, f, dt)
    if (!this.active) {
      this.look.x = this.look.y = 0
      return { mx: 0, mz: 0, dyaw: 0, dpitch: 0, btn: 0 }
    }
    const inv = settings.invert ? -1 : 1
    if (this.mode === 'mouse') {
      const k = this.keys,
        a = (x: string, y: string) => (k.has(x) || k.has(y) ? 1 : 0)
      f.mx += a('KeyD', 'ArrowRight') - a('KeyA', 'ArrowLeft')
      f.mz += a('KeyS', 'ArrowDown') - a('KeyW', 'ArrowUp')
      if (k.has('Space')) f.btn |= BTN.jump
      if (k.has('ShiftLeft') || k.has('ShiftRight')) f.btn |= BTN.dodge
      f.btn |= this.mouseBtn
      const s = 0.0021 * settings.mouse
      f.dyaw -= this.look.x * s
      f.dpitch -= this.look.y * s * inv
    } else if (this.mode === 'touch') {
      if (this.stick) {
        const l = Math.hypot(this.stick.x, this.stick.y)
        if (l > 0.12) {
          const k = Math.min(1, (l - 0.08) / 0.6) / l
          f.mx = this.stick.x * k
          f.mz = this.stick.y * k
        }
      }
      f.btn |= this.held
      const v = Math.hypot(this.look.x, this.look.y) / Math.max(dt, 0.004),
        acc = 1 + Math.min(1.1, v / 2600),
        s = 0.005 * settings.touch * acc * this.slow
      f.dyaw -= this.look.x * s
      f.dpitch -= this.look.y * s * 0.8 * inv
    }
    this.look.x = this.look.y = 0
    return f
  }
  private pad(p: Gamepad, f: Frame, dt: number) {
    const dz = settings.dead,
      ax = (i: number, j: number) => {
        const x = p.axes[i] ?? 0,
          y = p.axes[j] ?? 0,
          l = Math.hypot(x, y)
        if (l < dz) return [0, 0, 0]
        const k = Math.min(1, (l - dz) / (0.96 - dz))
        return [x / l, y / l, k]
      },
      L = ax(0, 1),
      R = ax(2, 3),
      b = p.buttons.map(x => x.pressed || x.value > 0.35),
      was = this.prev,
      hit = (i: number) => b[i] && !was[i]
    if (b.some((x, i) => x && !was[i]) || L[2] > 0.35 || R[2] > 0.35) {
      this.padAt = performance.now()
      this.setMode('pad')
    }
    if (this.capture) {
      const i = b.findIndex((x, i) => x && !was[i])
      if (i >= 0) {
        const c = this.capture
        this.capture = null
        this.prev = b
        c(i)
        return
      }
      this.prev = b
      return
    }
    const K = settings.keys
    if (!this.active) {
      const d = hit(12) ? 'up' : hit(13) ? 'down' : hit(14) ? 'left' : hit(15) ? 'right' : '',
        s = L[2] > 0.5 ? (Math.abs(L[0]) > Math.abs(L[1]) ? (L[0] > 0 ? 'right' : 'left') : L[1] > 0 ? 'down' : 'up') : ''
      if (d) this.onNav(d as 'up')
      this.navT -= dt
      if (s && (s !== this.navD || this.navT <= 0)) {
        this.onNav(s as 'up')
        this.navT = s === this.navD ? 0.13 : 0.38
      }
      this.navD = s
      if (hit(0)) this.onNav('ok')
      if (hit(1)) this.onNav('back')
      if (hit(9)) this.onNav('back')
    } else if (this.mode === 'pad') {
      const w = b[K.wheel]
      if (w !== this.wheel) {
        this.wheel = w
        this.onWheel(R[2] > 0.4 ? Math.atan2(R[1], R[0]) : null, w)
      } else if (w) this.onWheel(R[2] > 0.4 ? Math.atan2(R[1], R[0]) : null, true)
      f.mx = L[0] * L[2]
      f.mz = L[1] * L[2]
      if (!w) {
        const c = R[2] * R[2] * 0.75 + R[2] * 0.25,
          tgt = R[2] > 0.93 ? 1.55 : 1
        this.lookV += (tgt - this.lookV) * Math.min(1, dt * 5)
        const s = 3.5 * settings.pad * c * this.slow * this.lookV
        f.dyaw = -R[0] * s * dt
        f.dpitch = -R[1] * s * 0.62 * dt * (settings.invert ? -1 : 1)
      }
      if (b[K.fire]) f.btn |= BTN.fire
      if (b[K.alt]) f.btn |= BTN.alt
      if (b[K.jump]) f.btn |= BTN.jump
      if (b[K.dodge]) f.btn |= BTN.dodge
      if (hit(K.next)) this.onWeapon('next')
      if (hit(K.prev)) this.onWeapon('prev')
      if (hit(K.last)) this.onWeapon('last')
      if (b[K.board] !== was[K.board]) this.onBoard(b[K.board])
      if (hit(K.menu)) this.onMenu()
    }
    this.prev = b
  }
  remap(a: PadAct, done: () => void) {
    this.capture = i => {
      const o = Object.entries(settings.keys).find(([, v]) => v === i)
      if (o) settings.keys[o[0] as PadAct] = settings.keys[a]
      settings.keys[a] = i
      save()
      done()
    }
  }
  get playstation() {
    return /054c|playstation|dualsense|dualshock/i.test(this.padName || this.pads()?.id || '')
  }
}
export function padLabel(i: number, ps: boolean) {
  return (
    (ps
      ? ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', '↑', '↓', '←', '→', 'PS', 'Touchpad']
      : ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', '↑', '↓', '←', '→', 'Xbox', 'Share'])[i] ?? 'knop ' + i
  )
}
