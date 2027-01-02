// Alles wat bovenop het beeld ligt: spelscherm, menu's en scorebord
import './style.css'
import { type Harm, RULES, WEAPONS, type Player, type World } from '../sim/world.ts'
import { MAPS } from '../maps.ts'
import { SKINS, skinOf } from '../skins.ts'
import { type PadAct, PAD_DEFAULT, save, settings as S } from '../settings.ts'
import { type Input, padLabel } from '../input/input.ts'

const $ = <E extends HTMLElement = HTMLElement>(q: string) => document.querySelector(q) as E
export const esc = (s: string) => s.replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';')
// volledig adres: een los adres in een CSS-variabele wordt anders gezocht naast het stijlbestand
const base = new URL(import.meta.env.BASE_URL, document.baseURI).href.split('#')[0]
const COL = ['#E8F2FF', '#FF8A2A', '#FF3B2A', '#35C8FF', '#FF4FA3', '#E6DC2E', '#9A6BFF', '#3FD873', '#FFBE3C']
export const TEAMS = [
  { name: 'Rood', c: '#C8321F', t: '#ff6a4a' },
  { name: 'Blauw', c: '#2F6FD0', t: '#6fb0ff' }
]
/** Kleur bij een naam: die van het team, of in een vrij gevecht die van de skin */
const tone = (w: World, p: Player) => (w.mode.teams ? TEAMS[p.team].t : skinOf(p.skin).c)
const mask = (i: number) => `--m:url(${base}ui/i-${WEAPONS[i].id}.webp);--k:${COL[i]}`
const CROSS = [
  'M0-20V-9M0 20V9M-20 0H-9M20 0H9',
  'M-22-8A24 24 0 0 1-8-22M8-22A24 24 0 0 1 22-8M22 8A24 24 0 0 1 8 22M-8 22A24 24 0 0 1-22 8',
  'M-17-17l6 6M17-17l-6 6M-17 17l6-6M17 17l-6-6',
  'M0-26V-6M0 26V6M-26 0H-6M26 0H6',
  'M-20-6V6M20-6V6M-15 0H-8M15 0H8M0-15V-8',
  'M-20-10L-12-16M20-10L12-16M-9 8H9M-6 16H6M-3 24H3',
  'M-18-10L-9 0L-18 10M18-10L9 0L18 10',
  'M0-22L-10-12M0-22L10-12M-19 11L-16-3M-19 11L-5 14M19 11L16-3M19 11L5 14',
  'M-24 0A24 24 0 0 1 0-24M24 0A24 24 0 0 1 0 24M-13 0A13 13 0 0 0 0 13M13 0A13 13 0 0 0 0-13'
]
/** Meldingen als de map zelf iemand uitschakelt: uit zichzelf, of door een ander erin geduwd */
const DIED: Record<Harm, string> = {
    lava: ' viel in de lava',
    slijm: ' viel in het slijm',
    uitbarsting: ' stond in de uitbarsting',
    gloed: ' verbrandde aan de oven',
    straling: ' werd te veel bestraald',
    ventilator: ' raakte de ventilator',
    stroom: ' kreeg een stroomstoot',
    lift: ' kwam onder de lift'
  },
  PUSH: Record<Harm, string> = {
    lava: ' in de lava',
    slijm: ' in het slijm',
    uitbarsting: ' in de uitbarsting',
    gloed: ' tegen de oven',
    straling: ' tegen een splijtstaaf',
    ventilator: ' in de ventilator',
    stroom: ' tegen een kabel',
    lift: ' onder de lift'
  }
const time = (s: number) => {
  s = Math.max(0, Math.ceil(s))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}

const side = (t: string): Row => ({
  k: 'pick',
  t,
  o: TEAMS.map(f => f.name),
  i: () => S.team,
  s: i => {
    S.team = i
  }
})
type Row =
  | { k: 'go'; t: string; f: () => void; v?: string }
  | { k: 'btn'; t: string; f: () => void; v?: string }
  | { k: 'sm'; t: string; f: (say: (t: string) => void) => void; v?: string }
  | { k: 'pick'; t: string; o: string[]; i: () => number; s: (i: number) => void }
  | { k: 'range'; t: string; a: number; b: number; d: number; g: () => number; s: (v: number) => void; u?: (v: number) => string }
  | { k: 'text'; t: string; g: () => string; s: (v: string) => void }
export type MenuActs = {
  play: () => void
  bots: () => void
  host: () => void
  join: (code: string) => void
  resume: () => void
  quit: () => void
  share: () => void
  changed: (what: string) => void
  install: (() => void) | null
  /** Klap uit elke luidspreker; say toont welke */
  speakers: (say: (t: string) => void) => void
  click: () => void
}

export class Ui {
  screen = ''
  act: MenuActs
  input: Input
  back: (() => void) | null = null
  code = ''
  private seen = new Map<string, unknown>()
  private menu = $('#menu')
  constructor(act: MenuActs, input: Input) {
    this.act = act
    this.input = input
    $('#weps').innerHTML = WEAPONS.map(
      (_, i) => `<button class="plate" data-w="${i}" style="${mask(i)}"><i class="wi"></i><span></span></button>`
    ).join('')
    $('#weps').addEventListener('pointerdown', e => {
      const b = (e.target as HTMLElement).closest('[data-w]') as HTMLElement | null
      if (b) {
        e.preventDefault()
        this.input.onWeapon(+b.dataset.w!)
      }
    })
    $('#pause').addEventListener('click', () => this.input.onMenu())
    for (const q of ['#st-h', '#st-a']) $(q + ' .seg').innerHTML = '<i></i>'.repeat(5)
    $('#wheel').innerHTML = WEAPONS.map(
      (w, i) =>
        `<div style="${mask(i)};transform:translate(${(Math.sin((i / WEAPONS.length) * 6.2832) * 9.6).toFixed(2)}rem,${(-Math.cos((i / WEAPONS.length) * 6.2832) * 9.6).toFixed(2)}rem)"><i class="wi"></i>${w.name}</div>`
    ).join('')
    addEventListener('keydown', e => {
      if (!this.screen) return
      if (this.screen === 'join' && !e.ctrlKey && !e.metaKey) {
        if (/^[a-z0-9]$/i.test(e.key)) this.type(e.key.toUpperCase())
        if (e.key === 'Backspace') this.type('')
      }
      const typing = document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'text'
      const d = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as const)[e.key as 'ArrowUp'] as
        'up' | 'down' | 'left' | 'right' | undefined
      if (d && !(typing && (d === 'left' || d === 'right'))) {
        e.preventDefault()
        this.nav(d)
      }
      if (e.key === 'Escape') this.nav('back')
    })
  }
  /** Alleen de pagina aanraken als de waarde echt verandert */
  private set(k: string, v: unknown, f: () => void) {
    if (this.seen.get(k) !== v) {
      this.seen.set(k, v)
      f()
    }
  }
  text(q: string, v: string | number) {
    this.set(q, v, () => {
      $(q).textContent = String(v)
    })
  }
  // ---------- spelscherm
  hud(w: World, me: Player | undefined, onTarget: boolean) {
    if (!me) return
    const h = Math.max(0, Math.ceil(me.health)),
      a = Math.ceil(me.armor),
      am = me.ammo[me.wep]
    this.text('#st-h b', h)
    this.text('#st-a b', a)
    this.text('#st-w b', am < 0 ? '∞' : am)
    this.text('#st-w span', WEAPONS[me.wep].name)
    this.set('low', h < 30, () => $('#st-h').classList.toggle('low', h < 30))
    for (const [q, v] of [
      ['#st-h', h],
      ['#st-a', a]
    ] as const) {
      const n = Math.min(5, Math.ceil(v / 20))
      this.set(q + 'seg', n, () => document.querySelectorAll(q + ' .seg i').forEach((e, i) => e.classList.toggle('o', i < n)))
    }
    this.set('wep', me.wep, () => {
      document.body.style.setProperty('--wc', COL[me.wep])
      $('#st-w').setAttribute('style', mask(me.wep))
      document.querySelectorAll('#cross g path').forEach(p => p.setAttribute('d', CROSS[me.wep]))
    })
    WEAPONS.forEach((_, i) => {
      const has = me.has[i],
        n = me.ammo[i],
        k = `${has}|${n}|${i === me.wep}`
      this.set('w' + i, k, () => {
        const b = document.querySelector(`#weps [data-w="${i}"]`)!
        b.classList.toggle('off', !has)
        b.classList.toggle('no', !has || n === 0)
        b.classList.toggle('sel', i === me.wep)
        b.querySelector('span')!.textContent = n < 0 ? '∞' : String(n)
      })
    })
    const many = me.has.filter(Boolean).length > 5
    this.set('many', many, () => document.body.classList.toggle('many', many))
    const op = this.rank(w).find(p => p !== me)
    const T = w.mode.teams
    this.set('teams', T ? me.team : -1, () => {
      $('#s-me').style.color = $('#s-mn').style.color = T ? TEAMS[me.team].t : ''
      $('#s-op').style.color = $('#s-on').style.color = T ? TEAMS[1 - me.team].t : ''
      $('#s-mn').textContent = T ? TEAMS[me.team].name : 'Jij'
    })
    this.text('#s-me', T ? w.teams[me.team] : me.score)
    this.text('#s-time', time(w.left))
    this.text('#s-on', T ? TEAMS[1 - me.team].name : (op?.name ?? ''))
    this.text('#s-op', T ? w.teams[1 - me.team] : (op?.score ?? 0))
    this.set('on', onTarget, () => $('#cross').classList.toggle('on', onTarget))
    this.set('dead', me.alive, () => {
      $('#cross').style.visibility = me.alive ? '' : 'hidden'
    })
  }
  rank(w: World) {
    return [...w.players].sort((a, b) => b.score - a.score || a.deaths - b.deaths || a.id - b.id)
  }
  private hitA?: Animation
  private msgA?: Animation
  // animaties opnieuw starten zonder de browser de hele pagina te laten uitmeten; dat gaf een hapering bij elke treffer
  hit(kill: boolean, head = false) {
    const e = document.querySelector('#cross .hit')!
    if (this.hitA?.id === 'kill' && !kill && this.hitA.playState === 'running') return
    this.hitA?.cancel()
    e.setAttribute('class', kill ? 'hit kill' : head ? 'hit head' : 'hit')
    this.hitA = e.animate(
      [
        { opacity: 1, transform: 'scale(0.8)' },
        { opacity: 1, transform: 'scale(1.12)', offset: 0.4 },
        { opacity: 0, transform: 'scale(1)' }
      ],
      { duration: kill ? 500 : 220, easing: 'ease-out', id: kill ? 'kill' : 'hit' }
    )
  }
  hurt(angle: number) {
    const e = document.createElement('i')
    e.style.transform = `rotate(${angle}rad)`
    $('#dmg').append(e)
    setTimeout(() => e.remove(), 900)
  }
  message(s: string) {
    const m = $('#msg')
    m.textContent = s
    this.msgA?.cancel()
    this.msgA = m.animate(
      [
        { opacity: 0, transform: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'none' : 'scale(1.35)' },
        { opacity: 1, transform: 'none', offset: 0.08 },
        { opacity: 1, transform: 'none', offset: 0.8 },
        { opacity: 0, transform: 'none' }
      ],
      { duration: 2200, fill: 'forwards' }
    )
  }
  sub(html: string) {
    this.set('sub', html, () => {
      $('#sub').innerHTML = html
    })
  }
  net(s: string) {
    this.text('#net', s)
  }
  feed(W: World, by: Player | undefined, o: Player, w: number, me: number, z?: Harm) {
    const n = (p: Player) => `<b style="color:${p.id === me ? '#fff' : tone(W, p)}">${p.id === me ? 'Jij' : esc(p.name)}</b>`,
      d = document.createElement('div')
    const icon = w >= 0 ? `<i class="wi" style="${mask(w)}"></i>` : ''
    d.innerHTML =
      w >= 0
        ? (by && by !== o ? n(by) : '') + icon + n(o)
        : by && by !== o
          ? n(by) + ' duwde ' + n(o) + (z ? PUSH[z] : ' eruit')
          : n(o) + (z ? DIED[z] : ' viel uit de arena')
    if (o.id === me || by?.id === me) d.className = 'me'
    const f = $('#feed')
    f.append(d)
    while (f.children.length > 5) f.firstChild!.remove()
    setTimeout(() => d.remove(), 5500)
  }
  wheel(open: boolean, dir: number | null, me?: Player) {
    const e = $('#wheel')
    e.hidden = !open
    if (!open || !me) return -1
    const i = dir === null ? -1 : (Math.round((dir + Math.PI / 2) / ((Math.PI * 2) / WEAPONS.length)) + WEAPONS.length) % WEAPONS.length
    ;[...e.children].forEach((c, k) => {
      c.classList.toggle('no', !me.has[k])
      c.classList.toggle('sel', k === i && me.has[k])
    })
    return i >= 0 && me.has[i] ? i : -1
  }
  board(w: World | null, me = -1, title = '', note = '', rtt?: Map<number, number>) {
    const e = $('#board')
    e.hidden = !w
    e.classList.toggle('vol', !!w && w.players.length > 9)
    if (!w) {
      this.seen.delete('board')
      return
    }
    const on = !!rtt?.size,
      T = w.mode.teams,
      line = (p: Player) =>
        `<tr class="${p.id === me ? 'me' : ''}"><td><img src="${base}ui/skin/${skinOf(p.skin).id}.webp" alt="" style="--f:${tone(w, p)}"></td><td>${esc(p.name)}${p.bot >= 0 ? ' <span style="opacity:.6">bot</span>' : ''}</td><td>${p.score}</td><td>${p.deaths}</td>${on ? `<td>${p.bot >= 0 ? '' : rtt!.has(p.id) ? Math.round(rtt!.get(p.id)!) + ' ms' : ''}</td>` : ''}</tr>`,
      rank = this.rank(w),
      rows = T
        ? [0, 1]
            .sort((a, b) => w.teams[b] - w.teams[a])
            .map(
              t =>
                `<tr class="team" style="--f:${TEAMS[t].c}"><td colspan="2">Team ${TEAMS[t].name}</td><td>${w.teams[t]}</td><td></td>${on ? '<td></td>' : ''}</tr>` +
                rank
                  .filter(p => p.team === t)
                  .map(line)
                  .join('')
            )
            .join('')
        : rank.map(line).join('')
    const html = `<h1>${title || w.mode.name}</h1><p>${note || `Tot ${w.mode.score} uitschakelingen, nog ${time(w.left)}`}</p><table><tr><th></th><th>Piloot</th><th>Punten</th><th>Uitgeschakeld</th>${on ? '<th>Vertraging</th>' : ''}</tr>${rows}</table>`
    this.set('board', html, () => {
      e.innerHTML = html
    })
  }
  /** Melding in beeld zolang een map wordt opgehaald */
  busy(on: boolean) {
    this.menu.classList.toggle('busy', on)
  }
  // ---------- menu's
  show(name: string, data = '') {
    this.screen = name
    this.menu.hidden = !name
    this.menu.className = ['', 'main'].includes(name) ? '' : 'dim'
    this.back = null
    if (!name) {
      this.menu.innerHTML = ''
      return
    }
    const A = this.act,
      m = () => this.show('main'),
      diff = ['Rookie', 'Regular', 'Veteran', 'Elite', 'Champion']
    const arena: Row[] =
      MAPS.length < 2
        ? []
        : [
            {
              k: 'pick',
              t: 'Map',
              o: MAPS.map(m => m.name),
              i: () =>
                Math.max(
                  0,
                  MAPS.findIndex(m => m.id === S.map)
                ),
              s: i => {
                S.map = MAPS[i].id
                A.changed('map')
              }
            }
          ]
    const level: Row = {
        k: 'pick',
        t: 'Niveau van de bots',
        o: diff,
        i: () => S.level,
        s: i => {
          S.level = i
        }
      },
      bots = (max = 15): Row => ({
        k: 'range',
        t: 'Aantal bots',
        a: name === 'make' ? 0 : 1,
        b: max,
        d: 1,
        g: () => S.bots,
        s: v => {
          S.bots = v
        }
      })
    const team = S.mode === 'tdm'
    const mins: Row = {
        k: 'range',
        t: 'Speeltijd',
        a: 3,
        b: 20,
        d: 1,
        g: () => S.minutes,
        s: v => {
          S.minutes = v
        },
        u: v => v + ' min'
      },
      goal: Row = {
        k: 'range',
        t: 'Punten om te winnen',
        a: team ? 10 : 5,
        b: team ? 150 : 50,
        d: team ? 10 : 5,
        g: () => (team ? S.teamScore : S.score),
        s: v => {
          if (team) S.teamScore = v
          else S.score = v
        }
      },
      mode: Row[] = [
        {
          k: 'pick',
          t: 'Spelvorm',
          o: ['Iedereen', 'Team deathmatch'],
          i: () => +team,
          s: i => {
            S.mode = i ? 'tdm' : 'ffa'
            const n = this.focusables().indexOf(document.activeElement as HTMLElement),
              y = this.menu.scrollTop
            this.show(name)
            this.focusables()[n]?.focus({ preventScroll: true })
            this.menu.scrollTop = y
          }
        },
        ...(team ? [side('Jouw team')] : [])
      ]
    if (name === 'main') {
      const box = document.createElement('div')
      this.menu.innerHTML = `<img class="logo" src="${base}ui/logo.webp" alt="IRON ORBIT" width="1000" height="163">`
      box.className = 'main'
      this.menu.append(box)
      const rows: Row[] = [
        { k: 'go', t: 'Speel nu', f: A.play },
        ...arena,
        { k: 'btn', t: 'Potje maken', f: () => this.show('make') },
        { k: 'btn', t: 'Meedoen met code', f: () => this.show('join') },
        { k: 'btn', t: 'Oefenen met bots', f: () => this.show('bots') },
        { k: 'btn', t: 'Skins', v: skinOf(S.skin).name, f: () => this.show('skins') },
        { k: 'btn', t: 'Instellingen', f: () => this.show('settings') }
      ]
      if (A.install) rows.push({ k: 'btn', t: 'Installeren als app', f: () => A.install?.() })
      this.rows(box, rows)
      const side = document.createElement('div')
      side.innerHTML = `<div class="warn"><b>Let op:</b> dit spel toont bloed en losse lichaamsdelen. <button data-g>Bloed: ${{ vol: 'volledig', beperkt: 'beperkt', uit: 'uit' }[S.gore]}</button></div>`
      box.append(side)
      side.querySelector<HTMLElement>('[data-g]')!.onclick = e => {
        const o = ['vol', 'beperkt', 'uit'] as const
        S.gore = o[(o.indexOf(S.gore) + 1) % 3]
        save()
        A.changed('gore')
        ;(e.target as HTMLElement).textContent = 'Bloed: ' + { vol: 'volledig', beperkt: 'beperkt', uit: 'uit' }[S.gore]
      }
      const f = document.createElement('div')
      f.className = 'foot'
      f.innerHTML = `<img src="${base}ui/skin/${skinOf(S.skin).id}.webp" alt=""><div><b>${esc(S.name)}</b>${skinOf(S.skin).name}</div>`
      this.menu.append(f)
    } else if (name === 'bots') {
      this.head('Oefenen met bots', m)
      this.rows(this.menu, [
        ...mode,
        ...arena,
        level,
        bots(),
        mins,
        goal,
        { k: 'go', t: 'Start', f: A.bots },
        { k: 'sm', t: 'Terug', f: m }
      ])
    } else if (name === 'make') {
      this.head('Potje maken', m)
      this.rows(this.menu, [
        { k: 'go', t: 'Potje openen', f: A.host },
        ...mode,
        ...arena,
        bots(),
        level,
        mins,
        goal,
        { k: 'sm', t: 'Terug', f: m }
      ])
      this.par(
        'Jij bent de host: het potje draait op jouw apparaat en stopt als jij stopt. Met maximaal 8 mensen, en samen met de bots hoogstens 16. Is het vol, dan maakt een bot plaats.'
      )
    } else if (name === 'hosted') {
      this.head('Je potje staat open', A.resume)
      this.codeBox(data)
      this.rows(this.menu, [
        { k: 'go', t: 'Speel', f: A.resume },
        { k: 'btn', t: 'Link delen', f: A.share }
      ])
      this.par('Vrienden openen de link of typen de code bij "Meedoen met code". Ze kunnen op elk moment instappen.')
    } else if (name === 'join') {
      this.code = data
      this.head('Meedoen met code', m)
      this.codeBox(this.code)
      const k = document.createElement('div')
      k.className = 'keys'
      for (const c of 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789') {
        const b = document.createElement('button')
        b.className = 'key'
        b.dataset.f = ''
        b.textContent = c
        b.onclick = () => {
          this.type(c)
        }
        k.append(b)
      }
      this.menu.append(k)
      this.rows(this.menu, [
        {
          k: 'go',
          t: 'Meedoen',
          f: () => {
            if (this.code.length === 5) A.join(this.code)
            else
              this.menu
                .querySelector('.code')
                ?.animate([{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], 160)
          }
        },
        { k: 'sm', t: 'Laatste letter wissen', f: () => this.type('') },
        { k: 'sm', t: 'Terug', f: m }
      ])
      this.menu.classList.add('wide')
    } else if (name === 'link') {
      this.head('Je bent uitgenodigd', m)
      this.codeBox(data)
      this.rows(this.menu, [
        { k: 'go', t: 'Meedoen', f: () => A.join(data) },
        { k: 'btn', t: 'Naar het menu', f: m }
      ])
      this.par('Dit spel bevat bloed en losse lichaamsdelen. Uitzetten kan bij Instellingen.')
    } else if (name === 'wait') {
      this.head('Verbinden', A.quit)
      this.codeBox(data)
      this.par('We zoeken de host van dit potje. Dit duurt meestal een paar seconden.')
      this.rows(this.menu, [{ k: 'btn', t: 'Stoppen', f: A.quit }])
    } else if (name === 'gone') {
      this.head('Geen verbinding', m)
      this.par(data)
      this.rows(this.menu, [
        { k: 'go', t: 'Naar het menu', f: m },
        { k: 'btn', t: 'Andere code invoeren', f: () => this.show('join') }
      ])
    } else if (name === 'pause') {
      this.head(data ? 'Menu' : 'Pauze', A.resume)
      if (data) this.codeBox(data)
      this.rows(this.menu, [
        { k: 'go', t: 'Verder spelen', f: A.resume },
        ...(data ? [{ k: 'btn', t: 'Link delen', f: A.share } as Row] : []),
        { k: 'btn', t: 'Instellingen', f: () => this.show('settings', 'pause:' + data) },
        { k: 'btn', t: 'Potje verlaten', f: A.quit }
      ])
    } else if (name === 'skins') this.skins(data)
    else if (name === 'settings') this.settings(data)
    else if (name === 'pad') this.padMap(data)
    this.first()
  }
  first() {
    const f = this.focusables()
    ;(
      (this.screen === 'skins' ? this.menu.querySelector<HTMLElement>('.skin.sel') : null) ??
      (this.screen === 'join' ? f[0] : f.find(e => e.classList.contains('go'))) ??
      f[0]
    )?.focus({ preventScroll: true })
    this.menu.scrollTop = 0
  }
  /** Alle personages naast elkaar, met het gekozen personage groot in beeld */
  private skins(data: string) {
    const back = () => this.show(data || 'main')
    this.head('Skins', back)
    this.menu.classList.add('wide')
    const box = document.createElement('div'),
      grid = document.createElement('div'),
      big = document.createElement('div')
    box.className = 'skins'
    grid.className = 'grid'
    big.className = 'big'
    big.innerHTML = '<img alt=""><div><h2></h2><p></p></div>'
    const look = (id: string) => {
      const s = skinOf(id),
        im = big.querySelector('img')!
      im.src = `${base}ui/skin/${s.id}-f.webp`
      im.alt = s.name
      big.querySelector('h2')!.textContent = s.name
      big.querySelector('p')!.textContent = s.line
    }
    for (const s of SKINS) {
      const b = document.createElement('button')
      b.className = 'skin' + (s.id === skinOf(S.skin).id ? ' sel' : '')
      b.dataset.f = ''
      b.innerHTML = `<img src="${base}ui/skin/${s.id}.webp" alt="" width="192" height="160"><span>${s.name}</span>`
      b.onfocus = () => look(s.id)
      b.onclick = () => {
        this.act.click()
        S.skin = s.id
        save()
        grid.querySelector('.sel')?.classList.remove('sel')
        b.classList.add('sel')
        look(s.id)
        this.act.changed('skin')
      }
      grid.append(b)
    }
    box.append(grid, big)
    this.menu.append(box)
    this.rows(big.querySelector('div')!, [{ k: 'go', t: 'Klaar', f: back }])
    look(S.skin)
  }
  private head(t: string, back: () => void) {
    this.menu.innerHTML = `<h1>${t}</h1>`
    this.back = back
  }
  private par(t: string) {
    const p = document.createElement('p')
    p.textContent = t
    this.menu.append(p)
  }
  private codeBox(c: string) {
    const d = document.createElement('div')
    d.className = 'code'
    d.innerHTML = [0, 1, 2, 3, 4].map(i => `<i>${esc(c[i] ?? '')}</i>`).join('')
    this.menu.append(d)
  }
  type(c: string) {
    this.code = c ? (this.code + c).slice(0, 5) : this.code.slice(0, -1)
    this.menu.querySelectorAll('.code i').forEach((e, i) => {
      e.textContent = this.code[i] ?? ''
    })
    if (c) this.act.click()
  }
  private rows(to: HTMLElement, R: Row[]) {
    const box = document.createElement('div')
    box.className = 'rows'
    for (const r of R) {
      if (r.k === 'go' || r.k === 'btn' || r.k === 'sm') {
        const b = document.createElement('button')
        b.className = 'row ' + r.k
        b.dataset.f = ''
        b.innerHTML = `<span>${esc(r.t)}</span>${r.v ? `<span class="val">${esc(r.v)}</span>` : ''}`
        b.onclick = () => {
          this.act.click()
          r.f(t => {
            b.firstElementChild!.textContent = t
          })
        }
        box.append(b)
        continue
      }
      const d = document.createElement('div')
      d.className = 'row sm'
      d.tabIndex = 0
      d.dataset.f = ''
      d.innerHTML = `<span>${esc(r.t)}</span>`
      box.append(d)
      const v = document.createElement('div')
      v.className = 'val'
      d.append(v)
      if (r.k === 'text') {
        const i = document.createElement('input')
        i.type = 'text'
        i.maxLength = 14
        i.value = r.g()
        i.enterKeyHint = 'done'
        i.oninput = () => {
          r.s(i.value)
          save()
        }
        i.onkeydown = e => {
          if (e.key === 'Enter') i.blur()
        }
        v.append(i)
        ;(d as HTMLElement & { adj?: (n: number) => void }).adj = () => {
          r.s('Piloot ' + (10 + Math.floor(Math.random() * 90)))
          i.value = r.g()
          save()
        }
        continue
      }
      const s = document.createElement('span'),
        draw = () => {
          s.textContent = r.k === 'pick' ? r.o[r.i()] : r.u ? r.u(r.g()) : String(r.g())
        }
      const adj = (n: number) => {
        if (r.k === 'pick') r.s((r.i() + n + r.o.length) % r.o.length)
        else r.s(Math.round(Math.max(r.a, Math.min(r.b, r.g() + n * r.d)) * 100) / 100)
        draw()
        save()
        this.act.click()
      }
      for (const n of [-1, 1]) {
        const b = document.createElement('button')
        b.textContent = n < 0 ? '‹' : '›'
        b.tabIndex = -1
        b.setAttribute('aria-label', n < 0 ? 'Minder' : 'Meer')
        b.onclick = () => adj(n)
        v.append(b)
      }
      v.insertBefore(s, v.lastChild)
      draw()
      ;(d as HTMLElement & { adj?: (n: number) => void }).adj = adj
    }
    to.append(box)
  }
  private settings(data: string) {
    const back = () => {
        save()
        if (data.startsWith('pause:')) this.show('pause', data.slice(6))
        else this.show('main')
      },
      c = (k: string) => this.act.changed(k),
      pct = (v: number) => Math.round(v * 100) + '%'
    this.head('Instellingen', back)
    this.menu.classList.add('wide')
    const cols = document.createElement('div')
    cols.className = 'cols'
    this.menu.append(cols)
    const sec = (t: string, r: Row[]) => {
        const d = document.createElement('section')
        d.innerHTML = `<h2>${t}</h2>`
        cols.append(d)
        this.rows(d, r)
      },
      yes = (t: string, g: () => boolean, s: (b: boolean) => void): Row => ({
        k: 'pick',
        t,
        o: ['Uit', 'Aan'],
        i: () => (g() ? 1 : 0),
        s: i => s(!!i)
      })
    const Sp = ['auto', 'stereo', 'kop'] as const,
      Q = ['auto', 'laag', 'midden', 'hoog'] as const,
      Go = ['vol', 'beperkt', 'uit'] as const,
      sens = (t: string, k: 'mouse' | 'touch' | 'pad'): Row => ({
        k: 'range',
        t,
        a: 0.2,
        b: 3,
        d: 0.1,
        g: () => S[k],
        s: v => {
          S[k] = v
        },
        u: v => v.toFixed(1)
      })
    sec('Piloot', [
      {
        k: 'text',
        t: 'Naam',
        g: () => S.name,
        s: v => {
          S.name = v
        }
      },
      {
        ...side('Voorkeur bij teams')
      },
      ...(data ? [] : [{ k: 'sm', t: 'Skin kiezen', v: skinOf(S.skin).name, f: () => this.show('skins', 'settings') } as Row])
    ])
    sec('Beeld', [
      {
        k: 'pick',
        t: 'Bloed',
        o: ['Volledig', 'Beperkt', 'Uit'],
        i: () => Go.indexOf(S.gore),
        s: i => {
          S.gore = Go[i]
          c('gore')
        }
      },
      {
        k: 'pick',
        t: 'Kwaliteit',
        o: ['Automatisch', 'Laag', 'Midden', 'Hoog'],
        i: () => Q.indexOf(S.quality),
        s: i => {
          S.quality = Q[i]
          c('quality')
        }
      },
      {
        k: 'range',
        t: 'Kijkhoek',
        a: 75,
        b: 120,
        d: 5,
        g: () => S.fov,
        s: v => {
          S.fov = v
        },
        u: v => v + '°'
      }
    ])
    sec('Besturing', [
      sens('Kijksnelheid aanraken', 'touch'),
      sens('Kijksnelheid controller', 'pad'),
      sens('Kijksnelheid muis', 'mouse'),
      yes(
        'Richthulp',
        () => S.assist,
        b => {
          S.assist = b
        }
      ),
      yes(
        'Automatisch schieten',
        () => S.autofire,
        b => {
          S.autofire = b
        }
      ),
      yes(
        'Omhoog en omlaag omkeren',
        () => S.invert,
        b => {
          S.invert = b
        }
      ),
      {
        k: 'range',
        t: 'Dode zone sticks',
        a: 0.05,
        b: 0.35,
        d: 0.01,
        g: () => S.dead,
        s: v => {
          S.dead = v
        },
        u: pct
      },
      yes(
        'Trillen',
        () => S.rumble,
        b => {
          S.rumble = b
        }
      ),
      { k: 'sm', t: 'Knoppen van de controller', f: () => this.show('pad', data) }
    ])
    sec('Geluid', [
      {
        k: 'range',
        t: 'Volume',
        a: 0,
        b: 1,
        d: 0.1,
        g: () => S.volume,
        s: v => {
          S.volume = v
          c('volume')
        },
        u: pct
      },
      {
        k: 'range',
        t: 'Muziek',
        a: 0,
        b: 1,
        d: 0.1,
        g: () => S.music,
        s: v => {
          S.music = v
          c('volume')
        },
        u: pct
      },
      {
        k: 'pick',
        t: 'Weergave',
        o: ['Automatisch (5.1)', 'Stereo', 'Koptelefoon rondom'],
        i: () => Sp.indexOf(S.speakers),
        s: i => {
          S.speakers = Sp[i]
          c('speakers')
        }
      },
      { k: 'sm', t: 'Luidsprekers testen', f: say => this.act.speakers(say) },
      yes(
        'Stemmen van personages',
        () => S.cries,
        b => {
          S.cries = b
        }
      ),
      yes(
        'Omroepstem',
        () => S.voice,
        b => {
          S.voice = b
        }
      )
    ])
    this.rows(this.menu, [{ k: 'go', t: 'Klaar', f: back }])
    this.par(
      'Voor 5.1 moet je toestel of ontvanger in het systeem op 5.1 staan. Bots worden op je eigen toestel berekend. Breaker en Relay op basis van MakeHuman, materialen van Poly Haven, lettertype Saira Condensed, stemmen naar opnames uit Freedoom (zie licenties.txt).'
    )
  }
  private padMap(data: string) {
    const back = () => this.show('settings', data),
      n: Record<PadAct, string> = {
        fire: 'Vuur',
        alt: 'Tweede vuur',
        jump: 'Springen',
        dodge: 'Ontwijken',
        next: 'Volgend wapen',
        prev: 'Vorig wapen',
        last: 'Laatste wapen',
        wheel: 'Wapenwiel',
        board: 'Scorebord',
        menu: 'Menu'
      }
    this.head('Knoppen van de controller', back)
    this.par('Links lopen, rechts kijken. Kies een actie en druk daarna op de knop die je wilt gebruiken.')
    const ps = this.input.playstation
    this.rows(
      this.menu,
      (Object.keys(n) as PadAct[]).map(a => ({
        k: 'sm',
        t: n[a],
        v: padLabel(S.keys[a], ps),
        f: () => {
          const e = document.activeElement?.querySelector('.val')
          if (e) e.textContent = 'Druk op een knop'
          setTimeout(
            () =>
              this.input.remap(a, () => {
                this.show('pad', data)
                this.focusables()[Object.keys(n).indexOf(a)]?.focus()
              }),
            60
          )
        }
      }))
    )
    this.rows(this.menu, [
      {
        k: 'sm',
        t: 'Standaard terugzetten',
        f: () => {
          S.keys = { ...PAD_DEFAULT }
          save()
          this.show('pad', data)
        }
      },
      { k: 'go', t: 'Klaar', f: back }
    ])
  }
  focusables() {
    return [...this.menu.querySelectorAll<HTMLElement>('[data-f]')]
  }
  /** Menu's bedienen met controller of pijltoetsen */
  nav(a: 'up' | 'down' | 'left' | 'right' | 'ok' | 'back') {
    if (!this.screen) return
    const cur = document.activeElement as HTMLElement & { adj?: (n: number) => void },
      all = this.focusables()
    if (a === 'back') {
      this.act.click()
      this.back?.()
      return
    }
    if (a === 'ok') {
      if (cur?.adj) cur.adj(1)
      else if (all.includes(cur)) cur.click()
      else this.first()
      return
    }
    if (!all.includes(cur)) {
      this.first()
      return
    }
    if ((a === 'left' || a === 'right') && cur.adj) {
      cur.adj(a === 'left' ? -1 : 1)
      return
    }
    const r = cur.getBoundingClientRect(),
      cx = r.left + r.width / 2,
      cy = r.top + r.height / 2
    let best: HTMLElement | null = null,
      bd = 1e9
    for (const e of all) {
      if (e === cur) continue
      const q = e.getBoundingClientRect(),
        dx = q.left + q.width / 2 - cx,
        dy = q.top + q.height / 2 - cy,
        along = a === 'up' ? -dy : a === 'down' ? dy : a === 'left' ? -dx : dx,
        side =
          a === 'up' || a === 'down' ? Math.max(0, Math.max(q.left - r.right, r.left - q.right)) + Math.abs(dx) * 0.15 : Math.abs(dy) * 3
      if (along < 4) continue
      const d = along + side * 2
      if (d < bd) {
        bd = d
        best = e
      }
    }
    if (best) {
      best.focus({ preventScroll: true })
      best.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      this.act.click()
    }
  }
}
export const RULESET = RULES
