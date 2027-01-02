import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { SKINS } from '../src/skins.ts'
import { SPEAKERS, doppler, pan } from '../src/audio/pan.ts'
const near = (a: number, b: number, m = '') => assert.ok(Math.abs(a - b) < 1e-6, `${m} ${a} ${b}`)
test('geluid precies bij een luidspreker komt alleen daaruit', () => {
  SPEAKERS.forEach((a, i) => pan(a, 0, true).forEach((g, j) => near(g, i === j ? 1 : 0, `${i} ${j}`)))
})
test('even hard in elke richting, van ver en dichtbij', () => {
  for (let a = -7; a < 7; a += 0.05)
    for (const n of [0, 0.5, 1])
      near(
        pan(a, n, true).reduce((s, g) => s + g * g, 0),
        1
      )
})
test('stereo: rechts is rechts, achter is zachter', () => {
  const r = pan(Math.PI / 2, 0, false)
  assert.ok(r[1] > r[0] * 4 && !r[3] && !r[4])
  assert.ok(pan(Math.PI, 0, false)[0] < pan(0, 0, false)[0])
})
test('een raket klinkt hoger als hij komt en lager als hij weg is', () => {
  assert.ok(doppler(30) > 1.25 && doppler(-30) < 0.85 && doppler(0) === 1)
})
test('elk geluid dat het spel afspeelt bestaat', () => {
  const f = readFileSync('public/a/sfx.bin'),
    n = f.readUInt32LE(0),
    idx = JSON.parse(f.subarray(4, 4 + n).toString()),
    have = new Set(Object.keys(idx).map(k => k.replace(/\d+$/, ''))),
    src = readFileSync('src/audio/audio.ts', 'utf8')
  for (const m of src.matchAll(/^  (\w+): \[$/gm)) have.add(m[1])
  const main = readFileSync('src/main.ts', 'utf8'),
    rules = JSON.parse(readFileSync('src/sim/rules.json', 'utf8')),
    used = [...main.matchAll(/(?:a|audio)\.play\('(\w+)'/g)].map(m => m[1])
  used.push('orb', 'disc', 'fieldshot', 'wave', 'ric', 'clunk', 'field', 'stick', 'hole', 'arm', 'implode', 'orbhit', 'boomS', 'boom')
  used.push('plasma', 'saw', 'jet', 'idle', 'burn', 'tumble')
  for (const s of SKINS) for (const k of ['au', 'pijn', 'dood', 'val']) used.push(s.v[0] + k)
  for (const w of rules.weapons) used.push(w.id)
  for (const k of used) assert.ok(have.has(k), k)
  const [at, len] = Object.values(idx).at(-1) as number[]
  assert.equal(4 + n + at + len, f.length)
})
