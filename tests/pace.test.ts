import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Pacer } from '../src/render/pace.ts'
// Nagebootst toestel: scherm met vaste frequentie en een videokaart die langer rekent bij meer pixels
function phone(hz: number, ms: (t: number) => number, sec: number, max = 60) {
  let changes = 0
  const p = new Pacer({ max, onScale: () => changes++ }),
    R = 1000 / hz,
    shown: number[] = [],
    log: { t: number; scale: number; n: number }[] = []
  let ready = 0,
    seed = 3
  p.reset(0)
  for (let v = 1; v * R < sec * 1000; v++) {
    const t = v * R
    if (t < ready - 0.01) continue // vorige beeld is nog niet klaar: de browser slaat deze verversing over
    const dt = p.tick(t)
    if (!dt) continue
    seed = (seed * 16807) % 2147483647
    ready = t + ms(t) * p.scale * p.scale * (0.96 + (seed / 2147483647) * 0.08)
    p.cost(3)
    shown.push(t)
    log.push({ t, scale: p.scale, n: p.n })
  }
  const from = shown.findIndex(t => t > (sec * 1000) / 2),
    gaps = shown.slice(from + 1).map((t, i) => t - shown[from + i]),
    avg = gaps.reduce((a, b) => a + b, 0) / gaps.length,
    odd = gaps.filter(g => Math.abs(g - avg) > R * 0.5).length / gaps.length
  return { p, changes, fps: 1000 / avg, odd, log }
}
test('scherm van 120 Hz: vast op 60 en volle resolutie in plaats van wisselend 70', () => {
  const r = phone(120, () => 13, 60)
  assert.ok(Math.abs(r.fps - 60) < 1, 'fps ' + r.fps)
  assert.ok(r.odd < 0.01, 'ongelijke beelden ' + r.odd)
  assert.equal(r.p.scale, 1)
  assert.equal(r.changes, 0)
})
test('te zware videokaart: resolutie zakt een paar stappen en blijft daarna rustig', () => {
  const r = phone(60, () => 21, 120)
  assert.ok(r.fps > 58, 'fps ' + r.fps)
  assert.ok(r.odd < 0.05, 'ongelijke beelden ' + r.odd)
  assert.ok(r.changes <= 14, 'wisselingen ' + r.changes)
})
test('veel te zwaar: liever rustig 40 op een scherm van 120 Hz dan een vaag beeld', () => {
  const r = phone(120, () => 36, 120)
  assert.ok(r.fps > 38 && r.fps < 45, 'fps ' + r.fps)
  assert.ok(r.p.scale >= 0.7, 'schaal ' + r.p.scale)
})
test('toestel wordt warm en koelt weer af: resolutie komt terug', () => {
  const r = phone(60, t => (t < 20000 ? 24 : 9), 120)
  assert.ok(r.p.scale >= 0.99, 'schaal ' + r.p.scale)
  assert.ok(r.fps > 59)
})
test('tijdstappen lopen gelijk met de klok', () => {
  const p = new Pacer({ max: 60, onScale: () => {} })
  let s = 0
  p.reset(0)
  for (let i = 1; i <= 6000; i++) s += p.tick(i * 16.683 + (i % 2 ? 0.4 : -0.4))
  assert.ok(Math.abs(s - 6000 * 0.016683) < 0.05, 'som ' + s)
})
test('snelle computer met 144 Hz scherm mag vol tempo', () => {
  const r = phone(144, () => 4, 20, 240)
  assert.ok(r.fps > 142, 'fps ' + r.fps)
})
