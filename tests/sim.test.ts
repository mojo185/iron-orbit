import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { K, W, World, emptyCmd, WEAPONS, type Ev, centerOf } from '../src/sim/world.ts'
import { HostSession } from '../src/net/session.ts'
import { Bots, Nav } from '../src/sim/bots.ts'
import { BTN, fits, move, newBody } from '../src/sim/move.ts'
import { packSnap, readSnap } from '../src/net/wire.ts'
import { Collider, type LevelData } from '../src/sim/collide.ts'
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
for (const id of ['drydock9', 'skyhook', 'furnace', 'hollow']) {
  const M: LevelData = JSON.parse(readFileSync(new URL(`../level/${id}.json`, import.meta.url), 'utf8')),
    c = new Collider(M),
    n = new Nav(c)
  test(id + ': alles is bereikbaar en startpunten zijn vrij', () => {
    const s = n.near(M.spawns[0].slice(0, 3) as V3),
      bad: string[] = []
    assert.ok(M.items.length <= 32)
    assert.ok(M.spawns.length >= 18, 'te weinig startpunten voor 16 deelnemers')
    for (const p of [...M.items.map(i => i.p), ...M.spawns.map(s => s.slice(0, 3))] as V3[]) {
      const q = n.near(p)
      if (q < 0 || Math.abs(n.n[q][1] - p[1]) > 0.6) bad.push('geen looppunt ' + p)
      else if (q !== s && (!n.path(s, q).length || !n.path(q, s).length)) bad.push('geen route ' + p)
    }
    for (const p of M.spawns) if (!fits([p[0], p[1] + 0.1, p[2]], c)) bad.push('start zit vast ' + p)
    assert.deepEqual(bad, [])
    assert.ok(n.n.length > 400)
  })
  test(id + ': springplaten landen op hun doel', () => {
    for (const q of M.pads) {
      const b = newBody()
      b.pos = [q.p[0], q.p[1] + 0.05, q.p[2]]
      for (let i = 0; i < 400 && !(b.ground && i > 30); i++) move(b, cmd(), c, 1 / 60)
      assert.ok(Math.hypot(b.pos[0] - q.to[0], b.pos[1] - q.to[1], b.pos[2] - q.to[2]) < 2, q.p + ' landt op ' + b.pos)
    }
  })
  test(id + ': bots vechten en vallen er zelden zelf af', () => {
    const w = new World(M, 5, 5, 999),
      b = new Bots(w, n)
    for (let i = 0; i < 5; i++) w.addPlayer('b' + i, i % 2, 2)
    let k = 0,
      z = 0
    for (let i = 0; i < 60 * 120; i++) {
      b.step(1 / 60)
      w.step()
      for (const e of w.events) if (e.e === 'kill') e.by === e.p ? z++ : k++
      w.events.length = 0
    }
    assert.ok(k > 15 && z < k / 3, `${k} uitschakelingen, ${z} eigen schuld`)
  })
}
test('vol potje: 15 bots met eigen naam, hoogstens 8 skins, en niemand start in een ander', () => {
  for (const id of ['drydock9', 'skyhook', 'furnace', 'hollow']) {
    const s = new HostSession(map(id), { name: 'A', team: 0, skin: 'apex', mode: 'ffa', level: 2, bots: 15, minutes: 5, score: 99 }),
      P = s.w.players
    assert.equal(P.length, 16)
    assert.equal(new Set(P.map(p => p.name)).size, 16)
    assert.ok(new Set(P.map(p => p.skin)).size <= 8)
    for (const a of P) for (const b of P) if (a !== b) assert.ok(dist(a.body.pos, b.body.pos) > 1, id + ' ' + a.body.pos)
    for (let i = 0; i < 60; i++) s.step(emptyCmd())
    assert.equal(readSnap(packSnap(s.w, P[0], 1))!.ps.length, 16)
  }
})
const map = (id: string) => JSON.parse(readFileSync(new URL(`../level/${id}.json`, import.meta.url), 'utf8')) as LevelData
test('Skyhook: lage zwaartekracht, lift brengt je naar boven, vallen is uit', () => {
  const c = new Collider(map('skyhook')),
    b = newBody()
  b.pos = [0, 0.05, 0]
  let t = 0
  for (; t < 9.2; t += 1 / 60) {
    c.setTime(t)
    move(b, cmd(), c, 1 / 60)
  }
  assert.ok(Math.abs(b.pos[1] - 9.5) < 0.1, 'hoogte ' + b.pos)
  // onder de zakkende lift: niet vast en niet de ruimte in
  const q = newBody()
  q.pos = [0.5, -0.35, 0.3]
  for (t = 8; t < 24; t += 1 / 60) {
    c.setTime(t)
    move(q, cmd(), c, 1 / 60)
    if (t > 17.5 && t < 18.2) assert.ok(q.pos[1] > -0.4, 'onder de lift ' + q.pos)
  }
  assert.ok(q.pos[1] > -0.1 && fits([q.pos[0], q.pos[1] + 0.05, q.pos[2]], c), 'na de lift ' + q.pos)
  const w = new World(map('skyhook'), 1),
    p = w.addPlayer('a', 0)
  p.body.pos = [0, -3, 40]
  for (let i = 0; i < 120; i++) w.step()
  assert.ok(!p.alive && p.score === -1)
})
test('elk gevaar in elke map doet echt schade, en nergens op een startplek, voorwerp of springplaat', () => {
  for (const id of ['drydock9', 'skyhook', 'furnace', 'hollow']) {
    const M = map(id),
      c = new Collider(M)
    assert.ok(M.hazards!.length > 3, id)
    M.hazards!.forEach((z, i) => {
      // zet iemand op een plek in het gevaar waar een speler past
      const q = z.b
      let at: V3 | null = null,
        best = 1e9
      for (let y = Math.max(q[1] - 1.5, -1.7); y < q[4] - 0.1; y += 0.2)
        for (let x = q[0] + 0.05; x < q[3]; x += 0.15)
          for (let w = q[2] + 0.05; w < q[5]; w += 0.15) {
            const d = Math.hypot(x - (q[0] + q[3]) / 2, w - (q[2] + q[5]) / 2)
            if (d < best && c.inside(z, [x, y, w]) && fits([x, y, w], c)) {
              at = [x, y, w]
              best = d
            }
          }
      if (!at) return assert.equal(z.t, 'stroom', `${id} ${z.t} ${i} is niet te raken`)
      const w = new World(M, 1),
        p = w.addPlayer('a', 0)
      w.time = z.every ? z.every - 1 : 0
      for (let k = 0; k < 20; k++) {
        p.body.pos = [...at]
        p.body.vel = [0, 0, 0]
        p.protect = 0
        w.step()
      }
      // kijk naar de treffer en niet naar het leven: bij een levenskit wordt dat meteen aangevuld
      assert.ok(
        w.events.some(e => e.e === 'hurt' && e.z === z.t),
        `${id} ${z.t} ${i} doet niets op ${at}`
      )
      if (z.every) return
      for (const s of [...M.spawns, ...M.pads.map(q => q.p), ...M.items.map(q => q.p)])
        assert.ok(!c.inside(z, s.slice(0, 3) as V3), `${id} ${z.t} ligt op ${s}`)
    })
  }
})
test('Hollow Core: in elk koelbad brandt elke hoek', () => {
  const M = map('hollow'),
    c = new Collider(M)
  for (let x = -14; x <= 14; x += 0.5)
    for (let z = -14; z <= 14; z += 0.5) {
      const p: V3 = [x, -1.65, z]
      if (Math.hypot(x, z) > 7 && fits(p, c))
        assert.ok(
          M.hazards!.some(h => h.t === 'slijm' && c.inside(h, p)),
          'droog in het bad op ' + p
        )
    }
})
test('Skyhook: de zakkende lift doet pijn', () => {
  const w = new World(map('skyhook'), 1),
    p = w.addPlayer('a', 0)
  w.time = 9.5
  for (let i = 0; i < 60 * 9; i++) {
    if (w.time < 11) p.body.pos = [0.5, -0.35, 0.3]
    p.protect = 0
    w.step()
  }
  assert.ok(w.events.some(e => e.e === 'hurt' && e.z === 'lift'))
  assert.ok(p.health === 40, 'leven ' + p.health)
})
test('Skyhook: elke sprong is te halen door alleen rechtdoor te lopen en bij de rand te springen', () => {
  const M = map('skyhook'),
    c = new Collider(M),
    bad: string[] = []
  for (const j of M.jumps!)
    for (const [p, q] of j.back
      ? [
          [j.p, j.to],
          [j.to, j.p]
        ]
      : [[j.p, j.to]]) {
      const b = newBody(),
        yaw = Math.atan2(-(q[0] - p[0]), -(q[2] - p[2]))
      b.pos = [p[0], p[1] + 0.05, p[2]]
      let air = false
      for (let i = 0; i < 300; i++) {
        const k = { ...cmd(), yaw, mz: -1 },
          rand = c.ray([b.pos[0] - Math.sin(yaw) * 0.7, b.pos[1] + 0.6, b.pos[2] - Math.cos(yaw) * 0.7], [0, -2.2, 0]).t >= 1
        if (b.ground && rand && !air) {
          k.btn = BTN.jump
          air = true
        }
        move(b, k, c, 1 / 60)
        if (air && b.ground) break
      }
      if (!air || !b.ground || Math.abs(b.pos[1] - q[1]) > 0.6) bad.push(p + ' naar ' + q + ' eindigt op ' + b.pos.map(v => v.toFixed(1)))
    }
  assert.deepEqual(bad, [])
})
test('Furnace Row: lava brandt, uitbarsting waarschuwt 3 s en is dan dodelijk', () => {
  const w = new World(map('furnace'), 1),
    a = w.addPlayer('a', 0),
    b = w.addPlayer('b', 1)
  const put = () => {
    a.body.pos = [0, -1.5, 15.5]
    b.body.pos = [0, 0.05, 1]
    a.protect = b.protect = 0
  }
  put()
  for (let i = 0; i < 60; i++) w.step()
  assert.ok(a.health < 60 && b.health === 100, a.health + ' ' + b.health)
  const z = w.col.data.hazards![1]
  assert.deepEqual(
    [30, 36, 40].map(t => w.col.hazard(z, t)),
    [0, 1, 2]
  )
  w.time = 38.5
  for (let i = 0; i < 40; i++) w.step()
  assert.ok(!b.alive)
})
test('Hollow Core: de blaaskoker tilt je naar de bovenste ring', () => {
  const c = new Collider(map('hollow')),
    b = newBody()
  b.pos = [0, 0.05, 0]
  let top = 0
  for (let i = 0; i < 150; i++) {
    move(b, cmd(), c, 1 / 60)
    top = Math.max(top, b.pos[1])
  }
  assert.ok(top > 11, 'hoogte ' + top)
})
const duel = (wep: number, d = 8) => {
  const w = new World(L, 4)
  for (const i of w.items) i.wait = 999
  const a = w.addPlayer('a', 0),
    b = w.addPlayer('b', 1)
  a.body.pos = [-12, 5.01, 1]
  b.body.pos = [-12 + d, 5.01, 1]
  a.protect = b.protect = 0
  a.has[wep] = true
  a.ammo[wep] = WEAPONS[wep].ammo
  a.wep = wep
  const ev: Ev[] = [],
    run = (sec: number, btn = 0, pitch = 0) => {
      a.cmd = cmd({ yaw: -Math.PI / 2, pitch, wep, btn })
      for (let i = 0; i < sec * 60; i++) {
        w.step()
        ev.push(...w.events.splice(0))
      }
    }
  run(0.1)
  return { w, a, b, ev, run }
}
test('Cascade: bollen doen 24 schade, het veld 45 per seconde', () => {
  const q = duel(W.cascade)
  q.run(0.02, BTN.fire)
  q.run(0.5)
  assert.equal(q.b.health, 76)
  const f = duel(W.cascade)
  f.run(0.02, BTN.alt, -0.05)
  f.run(1.9)
  assert.ok(f.b.health >= 20 && f.b.health <= 70, 'leven ' + f.b.health)
  f.run(2.6)
  assert.equal(f.w.projs.length, 0)
})
test('schade hangt af van de raakplek en het wapen', () => {
  // Static: hoofd telt dubbel, benen minder
  const shot = (pitch: number, wep = 0) => {
    const q = duel(wep, 5)
    q.w.rng.next = () => 0.5
    q.run(0.02, BTN.fire, pitch)
    return q
  }
  const loss = (q: ReturnType<typeof duel>) => [q.ev.find(e => e.e === 'hurt')?.part, 100 - q.b.health]
  const [head, dh] = loss(shot(0)),
    [body, db] = loss(shot(-0.1)),
    [leg, dl] = loss(shot(-0.24))
  assert.equal(head, 'head')
  assert.ok(body === 'torso')
  assert.ok(String(leg).startsWith('leg'))
  assert.ok((dh as number) === 2 * (db as number) && (dl as number) < (db as number), `${dh} ${db} ${dl}`)
  // Longwave: romp of hoofd is raak, in het been overleef je
  assert.ok(!shot(-0.1, W.longwave).b.alive)
  assert.ok(shot(-0.24, W.longwave).b.alive)
  // elk snel wapen heeft hooguit zeven rompschoten nodig, elk zwaar wapen een voltreffer
  for (const i of [W.static, W.cascade, W.tether]) assert.ok(WEAPONS[i].fire.damage * 7 >= 100)
  for (const i of [W.comet, W.longwave, W.payload, W.geode]) assert.ok(WEAPONS[i].fire.damage >= 100)
})
test('Payload: stuitert en ontploft na 2 s, splintergranaat valt in vieren', () => {
  const q = duel(W.payload, 14)
  q.b.body.pos = [-12, 5.01, 20]
  q.run(0.02, BTN.fire, -0.5)
  q.run(1.8)
  assert.ok(q.ev.some(e => e.e === 'bounce'))
  assert.ok(!q.ev.some(e => e.e === 'boom'))
  q.run(0.4)
  assert.equal(q.ev.filter(e => e.e === 'boom').length, 1)
  const c = duel(W.payload, 14)
  c.run(0.02, BTN.alt)
  c.run(3)
  assert.equal(c.ev.filter(e => e.e === 'spawnProj' && e.q.kind === K.shrapnel).length, 4)
  assert.equal(c.w.projs.length, 0)
})
test('Tether: straal 170 per seconde tot 20 m, haak trekt naar de muur', () => {
  const q = duel(W.tether)
  q.run(0.4, BTN.fire, -0.08)
  assert.ok(q.b.health <= 50 && q.b.health >= 10, 'leven ' + q.b.health)
  const far = duel(W.tether, 21.5)
  far.run(0.5, BTN.fire)
  assert.equal(far.b.health, 100)
  const h = duel(W.tether)
  h.a.body.pos = [-2, 5.01, 4]
  let top = 0
  for (let i = 0; i < 60; i++) {
    h.run(0.016, BTN.alt, 1.2)
    top = Math.max(top, h.a.body.pos[1])
  }
  assert.ok(top > 12, 'hoogte ' + top)
  h.run(0.1)
  assert.ok(h.ev.some(e => e.e === 'unhook'))
})
test('Geode: kristal plakt en ontploft op bevel', () => {
  const q = duel(W.geode, 3)
  q.b.body.pos = [-12, 5.01, 20]
  q.run(0.02, BTN.fire, -0.6)
  q.run(1)
  assert.equal(q.w.projs.length, 1)
  q.b.body.pos = [q.w.projs[0].pos[0] + 2.6, 5.01, q.w.projs[0].pos[2]]
  q.run(0.3)
  assert.equal(q.w.projs.length, 1)
  q.run(0.02, BTN.alt)
  assert.equal(q.w.projs.length, 0)
  assert.ok(q.b.health < 90, 'leven ' + q.b.health)
})
test('Singularity: trekt aan en doet 200 schade, de golf duwt zonder schade, komt na 90 s terug', () => {
  const q = duel(W.singularity, 9)
  q.b.body.pos[2] = 4.5
  q.run(0.02, BTN.fire, -0.25)
  q.run(3)
  assert.ok(!q.b.alive && q.a.alive, 'leven ' + q.b.health)
  assert.ok(q.ev.some(e => e.e === 'kill' && e.gib))
  const g = duel(W.singularity, 5)
  g.run(0.02, BTN.alt)
  g.run(0.3)
  assert.equal(g.b.health, 100)
  assert.ok(g.b.body.pos[0] > -4.5, 'plek ' + g.b.body.pos)
  const w = new World(L, 1),
    i = w.items.findIndex(x => x.t === 'singularity')
  let warn = 0,
    back = 0
  for (let n = 0; n < 60 * 46; n++) {
    w.step()
    for (const e of w.events.splice(0)) {
      if (e.e === 'warn') warn = w.time
      if (e.e === 'itemBack' && e.i === i) back = w.time
    }
  }
  assert.ok(Math.abs(back - warn - 10) < 0.1, `${warn} ${back}`)
})
test('toestand gaat heel over de lijn', () => {
  const w = new World(L, 1),
    p = w.addPlayer('a', 0)
  p.has[8] = p.has[6] = true
  p.ammo[8] = 2
  p.wep = 8
  p.body.hook = [1.5, 2.5, -3.5]
  p.body.hookT = 1.25
  p.body.altHeld = true
  const s = readSnap(packSnap(w, p, 7))!
  assert.deepEqual(s.own!.has, p.has)
  assert.deepEqual(s.own!.ammo, p.ammo)
  assert.deepEqual(s.own!.body.hook, p.body.hook)
  assert.equal(s.own!.body.hookT, 1.25)
  assert.ok(s.own!.body.altHeld)
  assert.equal(s.ps[0].wep, 8)
})
test('teamspel: geen schade aan teamgenoten, punten per team en een winnend team', () => {
  const w = new World(L, 3, 10, 2, 'tdm'),
    a = w.addPlayer('a', 0),
    b = w.addPlayer('b', 0),
    c = w.addPlayer('c', 1)
  for (const p of w.players) p.protect = 0
  assert.ok(w.friends(a, b) && !w.friends(a, c) && !w.friends(a, a))
  w.damage(b, a, 500, [0, 0, 1], 0, 1, centerOf(b), 'torso')
  assert.ok(b.alive && b.health === 100)
  w.damage(c, a, 500, [0, 0, 1], 0, 1, centerOf(c), 'torso')
  assert.ok(!c.alive)
  assert.deepEqual(w.teams, [1, 0])
  w.damage(b, b, 500, [0, 0, 1], 0, 1, centerOf(b), 'torso')
  assert.deepEqual(w.teams, [0, 0], 'eigen schuld kost een punt')
  for (let i = 0; i < 2; i++) {
    c.alive = true
    c.health = 100
    c.protect = 0
    w.damage(c, a, 500, [0, 0, 1], 0, 1, centerOf(c), 'torso')
  }
  assert.ok(w.ended > 0)
  const end = w.events.find(e => e.e === 'end')
  assert.ok(end?.e === 'end' && end.team === 0)
  assert.deepEqual(readSnap(packSnap(w, a, 0))!.teams, [2, 0])
})
test('teams blijven in balans als mensen in- en uitstappen', () => {
  const o = { name: 'x', team: 0, skin: 'vex', mode: 'tdm' as const, level: 1, bots: 15, minutes: 5, score: 20 },
    s = new HostSession(L, o),
    diff = () => Math.abs(s.w.players.filter(p => p.team === 0).length * 2 - s.w.players.length)
  assert.equal(s.w.players.length, 16)
  assert.equal(diff(), 0)
  assert.equal(new Set(s.w.players.map(p => p.skin)).size, 8, 'niet meer dan acht skins')
  const ids: number[] = []
  for (let i = 0; i < 4; i++) {
    const p = s.w.addPlayer('m' + i, s.side(0), -1, 'orbis')
    ids.push(p.id)
    s.fill()
    assert.equal(s.w.players.length, 16)
    assert.ok(diff() <= 2, 'scheef ' + diff())
  }
  const t = (k: number) => s.w.players.filter(p => p.bot < 0 && p.team === k).length
  assert.ok(Math.abs(t(0) - t(1)) <= 1, 'mensen verdeeld')
  for (const id of ids) {
    s.w.removePlayer(id)
    s.fill()
    assert.ok(diff() <= 2, 'scheef na vertrek ' + diff())
  }
})
test('bots in een teamspel schieten alleen op tegenstanders', () => {
  const w = new World(L, 9, 10, 15, 'tdm'),
    b = new Bots(w)
  for (let i = 0; i < 8; i++) w.addPlayer('b' + i, i % 2, 2)
  let end: Ev | undefined,
    hurt = 0
  for (let n = 0; n < 60 * 240 && !end; n++) {
    b.step(1 / 60)
    w.step()
    for (const e of w.events) {
      if (e.e === 'hurt' && e.by >= 0 && e.by !== e.p) {
        hurt++
        assert.notEqual(w.get(e.by)!.team, w.get(e.p)!.team)
      }
      if (e.e === 'end') end = e
    }
    w.events.length = 0
  }
  assert.ok(hurt > 50 && end?.e === 'end' && end.team === (w.teams[0] > w.teams[1] ? 0 : 1))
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
    // het superwapen komt maar een paar keer per potje voor
    assert.ok(kills.slice(0, 8).every(k => k > 0))
  })
