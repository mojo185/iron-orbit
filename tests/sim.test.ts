import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { World, emptyCmd, WEAPONS, type Ev } from '../src/sim/world.ts'
import { Bots, Nav } from '../src/sim/bots.ts'
import { BTN, move, newBody, padLaunch } from '../src/sim/move.ts'
import { Collider } from '../src/sim/collide.ts'
import { dist, type V3 } from '../src/sim/math.ts'
const L = JSON.parse(readFileSync(new URL('../level/drydock9.json', import.meta.url), 'utf8'))
const col = new Collider(L)
const cmd = (o = {}) => ({ ...emptyCmd(), ...o })
const at = (x: number, y: number, z: number) => {
  const b = newBody()
  b.pos = [x, y + 0.05, z]
  for (let i = 0; i < 20; i++) move(b, cmd(), col, 1 / 60)
  return b
}
test('lopen haalt 10 m/s en stopt weer', () => {
  const b = at(-12, 0, 8.5)
  for (let i = 0; i < 60; i++) move(b, cmd({ yaw: -Math.PI / 2, mz: -1 }), col, 1 / 60)
  const s = Math.hypot(b.vel[0], b.vel[2])
  assert.ok(Math.abs(s - 10) < 0.4, 'snelheid ' + s)
  for (let i = 0; i < 60; i++) move(b, cmd(), col, 1 / 60)
  assert.ok(Math.hypot(b.vel[0], b.vel[2]) < 0.1)
})
test('doorspringen wint snelheid tot 18', () => {
  const b = at(-29, 0, -12.5)
  let m = 0
  b.pos[0] = -29
  for (let i = 0; i < 200; i++) {
    move(b, cmd({ yaw: -Math.PI / 2, mz: -1, btn: BTN.jump }), col, 1 / 60)
    if (b.pos[0] > 0) {
      b.pos[0] -= 25
    }
    m = Math.max(m, Math.hypot(b.vel[0], b.vel[2]))
  }
  assert.ok(m > 13 && m <= 18.2, 'max ' + m)
})
test('ontwijken gaat ongeveer 6 m', () => {
  const b = at(0, 0, 9)
  const x = b.pos[0]
  move(b, cmd({ mx: 1, btn: BTN.dodge }), col, 1 / 60)
  let n = 0
  while (!b.ground && n++ < 90) move(b, cmd(), col, 1 / 60)
  for (let i = 0; i < 20; i++) move(b, cmd(), col, 1 / 60)
  const d = Math.abs(b.pos[0] - x)
  assert.ok(d > 5 && d < 8.5, 'afstand ' + d)
})
test('hellingen zijn te beklimmen', () => {
  const b = at(1, 0, -12.5)
  for (let i = 0; i < 88; i++) move(b, cmd({ yaw: -Math.PI / 2, mz: -1 }), col, 1 / 60)
  assert.ok(b.pos[1] > 4.9, 'hoogte ' + b.pos + '')
  const c = at(-28.5, 5, 20)
  for (let i = 0; i < 100; i++) move(c, cmd({ mz: -1 }), col, 1 / 60)
  assert.ok(c.pos[1] > 9.4, 'top ' + c.pos)
})
test('springplaten landen op hun doel', () => {
  for (const q of L.pads) {
    const b = at(q.p[0], q.p[1], q.p[2])
    let n = 0
    while (n++ < 200) {
      move(b, cmd(), col, 1 / 60)
      if (b.ground && n > 20) break
    }
    assert.ok(dist(b.pos, q.to as V3) < 2.5, `plaat ${q.p} landt op ${b.pos}`)
  }
  void padLaunch
})
test('spullen en startplekken staan vrij op de vloer', () => {
  for (const s of [...L.spawns.map((s: number[]) => s.slice(0, 3)), ...L.items.map((i: { p: number[] }) => i.p)]) {
    const b = at(s[0], s[1], s[2])
    assert.ok(b.ground && dist(b.pos, s as V3) < 0.3, `${s} -> ${b.pos}`)
  }
})
test('explosiesprong komt rond 8 m', () => {
  const w = new World(L, 3)
  const p = w.addPlayer('a', 0)
  p.body.pos = [-12, 0.01, 8.5]
  p.has[2] = true
  p.ammo[2] = 5
  p.wep = 2
  for (let i = 0; i < 30; i++) {
    p.cmd = cmd({ pitch: -1.5, wep: 2 })
    w.step()
  }
  p.cmd = cmd({ pitch: -1.5, wep: 2, btn: BTN.jump | BTN.fire })
  let m = 0
  for (let i = 0; i < 120; i++) {
    w.step()
    p.cmd = cmd({ pitch: -1.5, wep: 2 })
    m = Math.max(m, p.body.pos[1])
  }
  assert.ok(m > 6 && m < 10, 'hoogte ' + m)
  assert.ok(p.health > 40 && p.health < 90, 'leven ' + p.health)
})
test('netwerk voor bots verbindt alle spullen', () => {
  const n = new Nav(col)
  const s = n.near(L.spawns[0])
  let bad = []
  for (const i of L.items) {
    if (!n.path(s, n.near(i.p)).length) bad.push('heen ' + i.p)
    if (!n.path(n.near(i.p), s).length) bad.push('terug ' + i.p)
  }
  assert.deepEqual(bad, [])
  assert.ok(n.n.length > 600)
})
for (const lvl of [0, 1, 2])
  test(`acht bots niveau ${lvl + 1} spelen een potje`, () => {
    const w = new World(L, 5 + lvl),
      b = new Bots(w)
    for (let i = 0; i < 8; i++) w.addPlayer('b' + i, i % 2, lvl)
    const c: Record<string, number> = {},
      kills: number[] = WEAPONS.map(() => 0)
    let falls = 0,
      end = 0,
      gib = 0,
      sev = 0
    const t0 = performance.now()
    let n = 0
    for (; n < 60 * 240 && !end; n++) {
      b.step(1 / 60)
      w.step()
      for (const e of w.events as Ev[]) {
        c[e.e] = (c[e.e] ?? 0) + 1
        if (e.e === 'kill') {
          if (e.w < 0) falls++
          else kills[e.w]++
          if (e.gib) gib++
          else if (e.parts.length) sev++
        }
        if (e.e === 'end') end = n
      }
      w.events.length = 0
      for (const p of w.players) assert.ok(p.body.pos.every(Number.isFinite))
    }
    console.log(
      `niveau ${lvl + 1}: ${(n / 60).toFixed(0)} s, kills per wapen ${kills}, gevallen ${falls}, uiteen ${gib}, ledematen ${sev}, spullen ${c.item}, ${((performance.now() - t0) / n).toFixed(3)} ms per stap, scores ${w.players.map(p => p.score)}`
    )
    assert.ok((c.kill ?? 0) > 10)
    assert.ok(falls < (c.kill ?? 0) * 0.15, 'te vaak gevallen: ' + falls)
    assert.ok(kills.every(k => k > 0))
  })
