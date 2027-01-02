// Alle maps: één bron voor botsing (spel) en beeld (Blender). Draai: node tools/level.ts
import { readFileSync, writeFileSync } from 'node:fs'
import { Nav } from '../src/sim/bots.ts'
import { Collider, type Hazard, type LevelData } from '../src/sim/collide.ts'
type B = LevelData['solids'][0]
let S: B[] = []
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, m: string, o: Partial<B> = {}) =>
  S.push({ k: 'box', b: [Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1)], m, ...o })
const ramp = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, dir: string, m: string) =>
  S.push({ k: 'ramp', b: [Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1)], dir, m })
// alles met 'twee' staat ook 180 graden gedraaid aan de andere kant, zodat de arena eerlijk is
const two = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, m: string, o: Partial<B> = {}) => {
  box(x0, y0, z0, x1, y1, z1, m, o)
  box(-x1, y0, -z1, -x0, y1, -z0, m, o)
}
const ramp2 = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, dir: string, m: string) => {
  ramp(x0, y0, z0, x1, y1, z1, dir, m)
  ramp(-x1, y0, -z1, -x0, y1, -z0, (dir[0] === '+' ? '-' : '+') + dir[1], m)
}
/** Rechtopstaand blok met een bolle plattegrond */
const prism = (p: number[][], y0: number, y1: number, m: string, o: Partial<B> = {}) => {
  const r = p.map(q => q.map(v => Math.round(v * 1000) / 1000)),
    X = r.map(q => q[0]),
    Z = r.map(q => q[1])
  S.push({ k: 'prism', b: [Math.min(...X), y0, Math.min(...Z), Math.max(...X), y1, Math.max(...Z)], p: r, m, ...o })
}
/** Hoekpunt van een regelmatige veelhoek; r is de afstand van het midden tot een zijde */
const corner = (cx: number, cz: number, r: number, k: number, n: number) => {
  const a = ((k + 0.5) * 2 * Math.PI) / n,
    R = r / Math.cos(Math.PI / n)
  return [cx + Math.cos(a) * R, cz + Math.sin(a) * R]
}
const poly = (cx: number, cz: number, r: number, n: number) => Array.from({ length: n }, (_, k) => corner(cx, cz, r, k, n))
/** Ringstuk k van n tussen straal r0 en r1 */
const sector = (cx: number, cz: number, r0: number, r1: number, k: number, n: number) => [
  corner(cx, cz, r0, k - 1, n),
  corner(cx, cz, r1, k - 1, n),
  corner(cx, cz, r1, k, n),
  corner(cx, cz, r0, k, n)
]
/** Leuning op rand k van een veelhoek; houdt spelers tegen, geen schoten */
const rail = (cx: number, cz: number, r: number, k: number, n: number, y: number, a = 0.06, b = 0.94) => {
  const i0 = corner(cx, cz, r - 0.12, k - 1, n),
    i1 = corner(cx, cz, r - 0.12, k, n),
    o0 = corner(cx, cz, r, k - 1, n),
    o1 = corner(cx, cz, r, k, n),
    L = (p: number[], q: number[], t: number) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
  prism([L(i0, i1, a), L(o0, o1, a), L(o0, o1, b), L(i0, i1, b)], y, y + 1.05, 'rail', { clip: true })
}
/** Rond gevaar: straal r om x, z tussen de hoogtes y0 en y1 */
const rond = (t: Hazard['t'], dps: number, x: number, z: number, r: number, y0: number, y1: number): Hazard => ({
  b: [x - r, y0, z - r, x + r, y1, z + r].map(v => Math.round(v * 100) / 100),
  r,
  dps,
  t
})
/** Gescheurde kabels die in beeld vonken, staan ook echt onder stroom. arena.py schrijft hun uiteinden in lamps.json */
const kabels = (id: string): Hazard[] => {
  const L = JSON.parse(readFileSync(new URL('../public/a/' + id + '/lamps.json', import.meta.url), 'utf8')) as { sparks: number[][] }
  return L.sparks.filter(p => p[1] > 1).map(([x, y, z]) => rond('stroom', 45, x, z, 0.9, y - 0.5, y + 0.6))
}
type Def = Omit<LevelData, 'solids' | 'items'> & { items: (string | number)[][] }
/** Schrijft de map weg, met voor Blender de plekken waar spelers kunnen komen */
const maak = (d: Def) => {
  const l: LevelData = { ...d, solids: S, items: d.items.map(([t, x, y, z]) => ({ t: t as string, p: [x, y, z] as number[] })) },
    col = new Collider(l),
    nav = new Nav(col),
    near = l.items.filter(i => nav.near(i.p as [number, number, number]) < 0).map(i => i.t)
  writeFileSync(new URL('../level/' + d.id + '.json', import.meta.url), JSON.stringify(l))
  writeFileSync('/tmp/' + d.id + '-plekken.json', JSON.stringify(nav.n.map(p => p.map(v => Math.round(v * 100) / 100))))
  console.log(
    d.name,
    S.length,
    'vormen',
    nav.n.length,
    'looppunten',
    l.items.length,
    'voorwerpen',
    near.length ? 'ONBEREIKBAAR ' + near : ''
  )
  S = []
}
// ---- schil
box(-30, -1, -21, 30, 0, 21, 'floor')
box(-32, -1, -23, -30, 21, 23, 'wall')
box(-30, -1, -23, 32, 21, -21, 'wall')
box(-30, -1, 21, 32, 21, 23, 'wall')
box(30, -1, -21, 32, 21, -13, 'wall')
box(30, -1, 13, 32, 21, 21, 'wall')
box(30, 15, -13, 32, 21, 13, 'steel')
box(-30, 20, -21, 30, 21, 21, 'dark')
// ---- buitendok: open rand, grootste beloning
box(30, -1, -6, 41, 0, 6, 'deck')
box(30, -0.6, 6, 32, 1.1, 13, 'haz')
box(30, -0.6, -13, 32, 1.1, -6, 'haz')
box(38.6, 0, -5.8, 40.8, 1.1, -4.6, 'haz')
box(38.6, 0, 4.6, 40.8, 1.1, 5.8, 'haz')
// ---- galerijen (5 m)
box(-30, 4.5, -21, 30, 5, -14, 'deck')
box(-30, 4.5, 14, 30, 5, 21, 'deck')
box(-30, 4.5, -14, -23, 5, 14, 'deck')
// ---- hellingen naar de galerijen
ramp(3, 0, -14, 13, 5, -11, '+x', 'deck')
box(13, 4.5, -14, 16, 5, -11, 'deck')
box(13.2, 0, -13.8, 14, 4.5, -11.2, 'conc')
ramp(-13, 0, 11, -3, 5, 14, '-x', 'deck')
box(-16, 4.5, 11, -13, 5, 14, 'deck')
box(-14, 0, 11.2, -13.2, 4.5, 13.8, 'conc')
// ---- scheepsromp: dek op 5 m met tunnel eronder
box(-14, 4.5, -6, 3, 5, 6, 'hull')
box(7, 4.5, -6, 14, 5, 6, 'hull')
box(3, 4.5, -6, 7, 5, -2.5, 'hull')
box(3, 4.5, 2.5, 7, 5, 6, 'hull')
two(-14, 0, -6, -4, 4.5, -5.5, 'hullred')
two(0, 0, -6, 14, 4.5, -5.5, 'hullred')
two(-4, 3.2, -6, 0, 4.5, -5.5, 'hullred')
ramp(14, 0, -2, 24, 5, 2, '-x', 'deck')
box(-23, 4.7, -1.5, -14, 5, 1.5, 'deck')
two(-8, 4.7, -14, -5.5, 5, -6, 'deck')
two(-14, 5, -6, -9.5, 7.4, -5.6, 'hullred')
two(-14, 5, -5.6, -13.6, 6.1, -2.4, 'hull')
two(9, 5, -6, 14, 6.1, -5.6, 'hull')
box(-3.2, 5, -1, -1.6, 6.2, 1, 'green')
// ---- toplaag (9,5 m)
box(-30, 9, -8, -22, 9.5, 8, 'deck')
ramp(-30, 5, 8, -27, 9.5, 19, '-z', 'deck')
box(-30, 9.2, -17, -27, 9.5, -8, 'deck')
box(-30, 9.2, -20, 0, 9.5, -17, 'deck')
box(0, 9.2, 17, 27, 9.5, 20, 'deck')
box(-22.4, 9.5, -8, -22, 10.6, -2.5, 'haz')
box(-22.4, 9.5, 2.5, -22, 10.6, 8, 'haz')
box(-30, 9.5, -1.2, -29, 12.4, 1.2, 'steel')
// ---- kolommen
for (const x of [-26, -19, 21, 27.5]) {
  box(x - 0.5, 0, -15.2, x + 0.5, 4.5, -14.2, 'conc')
  box(-x - 0.5, 0, 14.2, -x + 0.5, 4.5, 15.2, 'conc')
}
box(-24.2, 0, -7.5, -23.2, 4.5, -6.5, 'conc')
box(-24.2, 0, 6.5, -23.2, 4.5, 7.5, 'conc')
for (const z of [-7.4, 7.4]) box(-23.4, 5, z - 0.4, -22.6, 9, z + 0.4, 'steel')
// ---- containers en kisten
two(-23, 0, 7.6 - 17, -17, 2.6, 10 - 17, 'green')
two(-9, 0, -19.5, -3, 2.6, -17, 'hullred')
two(20, 0, -20.6, 26, 2.6, -18.2, 'hull')
two(-18.2, 0, -3.4, -17, 1.2, -2.2, 'steel')
two(-17.4, 0, -4.9, -16.2, 1.2, -3.7, 'yellow')
two(24.5, 0, 6.5, 25.9, 1.4, 7.9, 'steel')
two(-13.5, 5, -20.6, -11.5, 6.3, -19.2, 'steel')
two(18.5, 5, -16.2, 20.5, 6.3, -14.9, 'green')
two(24, 5, -20.8, 25.4, 6.4, -19.4, 'yellow')
maak({
  id: 'drydock9',
  hazards: kabels('drydock9'),
  name: 'Drydock 9',
  killY: -12,
  nav: [-29, 40.5, -20, 20, 19],
  crane: { box: [-1.75, 9.2, -17, 1.75, 9.5, 17], x0: -12, x1: 12, wait: 45, move: 8 },
  pads: [
    { p: [-15.7, 0, -9], to: [-15.7, 9.5, -18.5], apex: 12.6 },
    { p: [15.7, 0, 9], to: [15.7, 9.5, 18.5], apex: 12.6 },
    { p: [36.8, 0, -3.6], to: [23, 5, -17], apex: 11 }
  ],
  items: [
    ['shard', 0, 0, 0],
    ['shard', -26.5, 5, -10],
    ['comet', 10.8, 5, 2.6],
    ['longwave', -26, 9.5, 0],
    ['longwave', 27, 5, 17.5],
    ['comet', -20, 0, 18],
    ['cascade', 7, 5, -17],
    ['cascade', -8, 0, 10],
    ['payload', 20, 0, -16],
    ['payload', 4, 5, 17.5],
    ['tether', 8, 9.5, 18.5],
    ['tether', -2, 0, -9.5],
    ['geode', 22, 0, 12],
    ['geode', -28.5, 9.5, -12],
    ['singularity', 0.2, 5, 0],
    ['bigarmor', 38.5, 0, 0],
    ['mega', 20, 9.5, 18.5],
    ['armor', -10, 5, 3.5],
    ['armor', 0, 5, -17.5],
    ['armor', -26.5, 0, 0],
    ['health', -7, 0, -2],
    ['health', 9, 0, 2],
    ['health', -6, 5, 17.5],
    ['health', 14, 5, -19],
    ['health', 27, 0, -10],
    ['health', -14, 9.5, -18.5],
    ['health', 27, 0, 17]
  ],
  spawns: [
    [-27, 0, 17, -0.74],
    [27, 0, -16, 2.34],
    [-27, 0, -17, -2.34],
    [16, 0, 17, 0.74],
    [-25, 5, 11.5, -1.57],
    [28, 5, -17.5, 1.94],
    [28, 5, 17.5, 1.24],
    [-10, 5, -17.5, -3.14],
    [-16, 0, 5, -1.57],
    [22, 0, -4, 1.57],
    [-24.5, 9.5, 5, -1.57],
    [4, 9.5, 18.5, -0.34],
    [3, 0, 0, 1.57],
    [9, 5, -16.5, 2.75],
    [-4.5, 0, 18, -0.39],
    [37.5, 0, 1.5, 1.18],
    [-27, 0, -3, -1.57],
    [-7.5, 5, -3, -1.57]
  ]
})

// ================ Skyhook: eilanden rond een ruimtelift, lage zwaartekracht, vallen is uit
// Langs elke rand staat een leuning; alleen waar je naar een ander platform springt zit een opening
const leuning = (x0: number, z0: number, x1: number, z1: number, y: number) => {
  const l = Math.hypot(x1 - x0, z1 - z0),
    nx = ((z1 - z0) / l) * 0.06,
    nz = (-(x1 - x0) / l) * 0.06
  prism(
    [
      [x0 - nx, z0 - nz],
      [x0 + nx, z0 + nz],
      [x1 + nx, z1 + nz],
      [x1 - nx, z1 - nz]
    ],
    y,
    y + 1.05,
    'rail',
    { clip: true }
  )
}
/** Achthoekig eiland; dicht = randen met een leuning, open = randen met een sprongopening in het midden */
const eiland = (x: number, z: number, r: number, y: number, dicht: number[], open: number[] = []) => {
  prism(poly(x, z, r, 8), y - 1, y, 'deck')
  for (const k of dicht) rail(x, z, r, k, 8, y, 0.01, 0.99)
  for (const k of open) {
    rail(x, z, r, k, 8, y, 0.01, 0.27)
    rail(x, z, r, k, 8, y, 0.73, 0.99)
  }
}
// bodem van de liftschacht: wie erin stapt terwijl de lift boven is, valt niet de ruimte in
box(-1.8, -1, -1.8, 1.8, -0.35, 1.8, 'dark')
// voet van de toren, met vleugels die je opvangen als je van een brug valt
box(-9, -1, 1.8, 9, 0, 7, 'deck')
box(-9, -1, -12, 9, 0, -1.8, 'deck')
two(-9, -1, -1.8, -1.8, 0, 1.8, 'deck')
two(-17, -1, -7, -9, 0, 5, 'deck')
for (const s of [-1, 1])
  prism(
    [
      [5.385 * s, 7],
      [9 * s, 7],
      [9 * s, 10.615]
    ],
    -1,
    0,
    'deck'
  )
for (const s of [-1, 1]) {
  leuning(9 * s, 5, 9 * s, 10.4, 0)
  leuning(9 * s, -12, 9 * s, -7, 0)
  leuning(2.6 * s, -11.94, 9 * s, -11.94, 0)
  leuning(16.94 * s, -7, 16.94 * s, 5, 0)
}
leuning(-17, 4.94, -9, 4.94, 0)
leuning(9, 4.94, 17, 4.94, 0)
leuning(-17, -6.94, -9, -6.94, 0)
leuning(9, -6.94, 17, -6.94, 0)
// liftschacht: vier poten met een ring op 5 en 9,5 m
for (const x of [-4.6, 4.6]) for (const z of [-4.6, 4.6]) box(x - 0.4, -14, z - 0.4, x + 0.4, 34, z + 0.4, 'steel')
for (const [y, r] of [
  [5, 5.5],
  [9.5, 3.9]
]) {
  box(-r, y - 0.5, 1.8, r, y, r, 'deck')
  box(-r, y - 0.5, -r, r, y, -1.8, 'deck')
  two(-r, y - 0.5, -1.8, -1.8, y, 1.8, 'deck')
}
ramp(-6, 0, -9, 6, 5, -6.6, '-x', 'deck')
box(-9, 4.5, -9, -6, 5, -1, 'deck')
// bruggen naar de twee grote platforms
box(-16.4, 4.5, -5, -5.5, 5, -1, 'deck')
box(3.9, 9, -4.2, 17.4, 9.5, -0.6, 'deck')
leuning(-16, -1.06, -5.7, -1.06, 5)
leuning(-16, -4.94, -9, -4.94, 5)
leuning(5.3, -0.66, 17, -0.66, 9.5)
leuning(5.3, -4.14, 17, -4.14, 9.5)
// eilanden: hoofddek, vrachtdek, west, oost, twee buitenposten en het kraaiennest
eiland(0, 20, 13, 0, [0, 1, 2, 3], [4])
rail(0, 20, 13, 7, 8, 0, 0.5, 0.99)
rail(0, 20, 13, 5, 8, 0, 0.01, 0.5)
eiland(0, -29, 12, 0, [0, 1, 3, 4, 5, 6, 7], [2])
eiland(-26, -5, 10, 5, [1, 3, 4, 5, 6], [2, 7])
eiland(27, -4, 10, 9.5, [0, 1, 3, 6, 7], [2, 5])
eiland(-27, 17, 8, 0, [1, 2, 3, 4, 5, 6, 7], [0])
eiland(27, 20, 8, 5, [0, 1, 2, 3, 5, 6, 7], [4])
eiland(-20, 33, 5, 9.5, [1, 2, 3, 4, 5], [0, 7])
// springstenen: twee bij het wrak dat boven het vrachtdek hangt, twee als hoge route achter het hoofddek.
// Een sprong op volle snelheid is ongeveer 12 m ver, dus hun midden ligt zo ver van de rand waar je afzet
for (const [x, z, y] of [
  [-19, -24.5, 5],
  [19, -27, 5],
  [-3.4, 31.5, 9.5],
  [10.8, 31.5, 9.5]
])
  prism(poly(x, z, 3.4, 8), y - 0.7, y, 'deck')
box(-7, 4, -33, 7, 5, -23, 'hull')
// dekking
box(-7.6, 0, 14.4, -3.8, 2.3, 16.8, 'green')
box(-3.6, 0, 15.4, -2.2, 1.3, 16.9, 'green')
box(4.4, 0, 24.6, 6, 1.5, 26.2, 'steel')
box(6.1, 0, 23.9, 7.3, 1.1, 25.2, 'yellow')
box(-1.6, 0, 30.4, 1.6, 1.3, 31.4, 'conc')
box(6.2, 0, 14.6, 8.6, 1.4, 16, 'hullred')
box(-9.4, 0, 25, -7.8, 1.4, 27.4, 'steel')
box(-8.4, 0, -36.4, -4.6, 2.4, -34, 'green')
box(4.4, 0, -24, 6.4, 1.4, -22, 'steel')
box(-6.4, 0, -25, -4.6, 1.4, -23, 'yellow')
box(5, 0, -35.8, 8.6, 1.5, -34.4, 'conc')
box(-29.6, 5, -3, -27.6, 6.5, -0.6, 'hullred')
box(-25, 5, -12.4, -23, 6.4, -10.6, 'steel')
box(-33.6, 5, -6.4, -32, 6.3, -3.6, 'green')
box(28.6, 9.5, -10.4, 31, 10.9, -8.4, 'green')
box(22.6, 9.5, 0.6, 24.4, 10.8, 2.4, 'steel')
box(31.4, 9.5, -1, 33, 11.5, 2.4, 'hull')
box(-31, 0, 20, -28.8, 1.5, 21.6, 'hullred')
box(-25.4, 0, 12, -23.6, 1.3, 13.6, 'steel')
box(28.6, 5, 22.6, 30.8, 6.5, 24.4, 'green')
box(24, 5, 15, 25.6, 6.3, 16.6, 'yellow')
box(3.6, 5, -26.4, 5.6, 6.5, -24.8, 'hullred')
box(5.2, 0, 4.6, 6.6, 1.4, 6, 'steel')
box(-15, 0, 2.4, -13, 1.5, 4, 'green')
box(13, 0, -6, 15.2, 1.5, -4.4, 'yellow')
maak({
  id: 'skyhook',
  name: 'Skyhook',
  killY: -14,
  gravity: 13,
  void: true,
  hazards: kabels('skyhook'),
  nav: [-37.5, 37.5, -42, 39, 16],
  crane: { box: [-1.7, -0.3, -1.7, 1.7, 0, 1.7], axis: 'y', x0: 0, x1: 9.5, wait: 5, move: 4 },
  pads: [
    { p: [-4, 0, 28], to: [-19, 9.5, 32.5], apex: 14 },
    { p: [10.4, 0, 20], to: [26, 5, 20], apex: 10 },
    { p: [-32, 0, 16], to: [-29, 5, -6], apex: 11 },
    { p: [32, 5, 18], to: [29, 9.5, -4], apex: 14 },
    { p: [-10, 0, -33], to: [-31, 5, -6], apex: 12 },
    { p: [10, 0, -33], to: [31, 9.5, -5.5], apex: 15 },
    { p: [0, 5, -31.4], to: [22, 9.5, -5], apex: 14 }
  ],
  jumps: [
    { p: [-10.5, 0, 19.5], to: [-22.5, 0, 17.3], back: true },
    { p: [0, 0, -9.7], to: [0, 0, -20], back: true },
    { p: [-19, 5, -8.8], to: [-19, 5, -24.5], back: true },
    { p: [-19, 5, -24.5], to: [-4.5, 5, -26.5], back: true },
    { p: [4, 5, -27], to: [19, 5, -27], back: true },
    { p: [20, 9.5, -8], to: [19, 5, -27] },
    { p: [-17.6, 9.5, 33], to: [-3.4, 9.5, 31.5], back: true },
    { p: [-3.4, 9.5, 31.5], to: [10.8, 9.5, 31.5], back: true },
    { p: [10.8, 9.5, 31.5], to: [26, 5, 20.7] },
    { p: [-26, 5, 2], to: [-27, 0, 13] },
    { p: [27, 9.5, 3], to: [27, 5, 16] },
    { p: [22, 5, 20], to: [9, 0, 21] },
    { p: [-16.5, 9.5, 29.5], to: [-7, 0, 22] }
  ],
  items: [
    ['shard', 0, 0, 21],
    ['cascade', -2, 0, 26.5],
    ['cascade', 13, 0, 1.5],
    ['cascade', 27, 9.5, -7.5],
    ['geode', 7, 0, -4],
    ['geode', -24, 0, 18],
    ['payload', -13, 0, -2],
    ['payload', 29.5, 5, 20],
    ['comet', -23, 5, -4],
    ['comet', 3, 0, -31],
    ['tether', -7.5, 5, -7],
    ['shard', -2, 0, -25],
    ['longwave', -21, 9.5, 34.5],
    ['longwave', 31, 9.5, -6],
    ['singularity', 0, 5, -27],
    ['mega', -30.5, 5, -9],
    ['bigarmor', -2.8, 9.5, 2.8],
    ['armor', 32, 9.5, -3.4],
    ['armor', 0, 0, 10.5],
    ['armor', 0, 0, -33.6],
    ['health', -9, 0, 17],
    ['health', 9, 0, 26],
    ['health', 3, 0, -10.6],
    ['health', -30.5, 0, 13],
    ['health', -27, 5, 2.6],
    ['health', 24.5, 9.5, -9],
    ['health', 25, 5, 24],
    ['health', 3.6, 5, 3.4],
    ['health', -7, 0, -31.5],
    ['health', 19, 5, -27],
    ['armor', 10.8, 9.5, 31.5]
  ],
  spawns: [
    [-5, 0, 29, -0.7],
    [2, 0, 24, 0],
    [9.5, 0, 17.5, 0.9],
    [-6.4, 0, 9, 0],
    [7.6, 0, 2, 1.57],
    [-7, 0, -4, -1.57],
    [-31, 5, -4, -1.57],
    [-20, 5, -2, -1.57],
    [24, 9.5, -2, 1.57],
    [30, 9.5, 2.6, 0.8],
    [-27, 0, 18.6, -1.57],
    [27, 5, 18, 0.8],
    [-2, 0, -36.4, 3.14],
    [7, 0, -28, 2.4],
    [3, 5, -3, 1.57],
    [-22.5, 9.5, 33, -0.79],
    [14, 0, -1.5, 1.57],
    [-24, 0, 21, -0.79]
  ]
})

// ================ Furnace Row: twee gespiegelde smeltovens met een lavagoot; de uitbarsting sluit de middenroute
box(-33, -3, -20, -3, 0, 20, 'floor')
box(3, -3, -20, 33, 0, 20, 'floor')
box(-3, -3, -20, 3, -1.6, 20, 'dark')
two(-35, -3, -22, -33, 21, 22, 'wall')
two(-33, -3, -22, 33, 21, -20, 'wall')
box(-33, 20, -20, 33, 21, 20, 'dark')
// bruggen over de goot
box(-3, -0.4, -1.7, 3, 0, 1.7, 'deck')
two(-3, -0.4, -14, 3, 0, -11, 'deck')
// galerijen langs de korte kanten
two(-33, 4.5, -20, 33, 5, -15, 'deck')
ramp2(-33, 0, -4, -29, 5, 10, '+z', 'deck')
two(-33, 4.5, 10, -29, 5, 15, 'deck')
// ovens met ringpaden
for (const s of [-1, 1]) {
  prism(poly(17 * s, 0, 7.5, 12), 0, 20, 'hullred')
  for (let k = 0; k < 12; k++) {
    prism(sector(17 * s, 0, 7.5, 10.8, k, 12), 4.6, 5, 'deck')
    // bovenste ring alleen aan de kant van de goot, met de trap ernaartoe
    const q = s < 0 ? k : (k + 6) % 12
    if (q <= 4 || q >= 8) prism(sector(17 * s, 0, 7.5, 10, k, 12), 9.2, 9.5, 'deck')
  }
}
two(-18.5, 4.7, -15, -15.5, 5, -10.4, 'deck')
two(-18.5, 4.7, 10.4, -15.5, 5, 15, 'deck')
two(-10.6, 4.7, -8.7, 10.6, 5, -6.3, 'deck')
// bovenroute: helling op de galerij, preekstoel boven de goot, loopbrug naar de ring
ramp2(-14.5, 5, -20, -3, 9.5, -17.6, '+x', 'deck')
two(-3, 9, -20, 3, 9.5, -15, 'deck')
two(3, 9.2, -17.5, 18.5, 9.5, -15, 'deck')
two(15.5, 9.2, -15, 18.5, 9.5, -9.6, 'deck')
// pijlers onder de galerijen
for (const x of [-26, -12, 8, 24]) two(x - 0.5, 0, -16, x + 0.5, 4.5, -15, 'conc')
// dekking: betonblokken langs de goot, gietblokken en containers achter de ovens
two(-6.6, 0, -6.4, -6, 1.5, -3.6, 'conc')
two(-6.6, 0, 5.2, -6, 1.5, 8, 'conc')
two(-8.6, 0, -18.8, -4.6, 2.4, -16.8, 'hull')
two(-24, 0, 12.4, -21.6, 1.4, 14.2, 'yellow')
two(-32.6, 0, -13, -30, 2.6, -7, 'green')
two(-28, 0, -3, -26.4, 1.4, -1.2, 'steel')
two(-12.5, 0, 15.5, -10.7, 1.5, 17.3, 'steel')
two(-24, 5, -19.6, -22, 6.4, -18, 'steel')
two(9, 5, 17.8, 11, 6.4, 19.4, 'green')
two(22, 5, -16.6, 24, 6.2, -15.4, 'conc')
const goot: Hazard[] = [
  { b: [-3, -4, -20, 3, -1.1, 20], dps: 70, t: 'lava' },
  { b: [-3.2, -2, -5, 3.2, 12, 5], dps: 260, t: 'uitbarsting', every: 42, warn: 3, dur: 4 },
  // smeltmonden aan de uiteinden van de goot
  { b: [-1.7, -1.7, -20, 1.7, 2.7, -18.2], dps: 120, t: 'gloed' },
  { b: [-1.7, -1.7, 18.2, 1.7, 2.7, 20], dps: 120, t: 'gloed' },
  // gloeiende sleuven in de ovens; dezelfde vlakken als in tools/art/maps/furnace.py
  ...[-17, 17].flatMap(x =>
    Array.from({ length: 12 }, (_, k) => k)
      .filter(k => k % 3 !== 1)
      .map(k => rond('gloed', 40, x + Math.cos((k * Math.PI) / 6) * 7.6, Math.sin((k * Math.PI) / 6) * 7.6, 0.9, 0.5, 16.6))
  ),
  ...kabels('furnace')
]
maak({
  id: 'furnace',
  name: 'Furnace Row',
  killY: -8,
  nav: [-32, 32, -19, 19, 18.5],
  crane: { box: [-2.2, 9.2, -2, 2.2, 9.5, 2], x0: -4.7, x1: 4.7, wait: 6, move: 4 },
  hazards: goot,
  pads: [
    { p: [-10.5, 0, -12.5], to: [-16, 9.5, -8.7], apex: 12.5 },
    { p: [10.5, 0, 12.5], to: [16, 9.5, 8.7], apex: 12.5 },
    { p: [-30, 0, 17.5], to: [-24, 5, 17.5], apex: 8 },
    { p: [30, 0, -17.5], to: [24, 5, -17.5], apex: 8 }
  ].slice(0, 2),
  items: [
    ['singularity', 0, 0, 0],
    ['mega', 0, 9.5, -17.5],
    ['bigarmor', 0, 9.5, 17.5],
    ['comet', -7.6, 5, 0],
    ['comet', 7.6, 5, 0],
    ['longwave', -31, 5, 17.5],
    ['longwave', 31, 5, -17.5],
    ['shard', -5, 0, -9.5],
    ['shard', 5, 0, 9.5],
    ['cascade', -26.6, 0, 6],
    ['cascade', 26.6, 0, -6],
    ['payload', -28, 0, -17],
    ['payload', 28, 0, 17],
    ['tether', -15, 9.5, 8.7],
    ['tether', 15, 9.5, -8.7],
    ['geode', -17, 0, 12.6],
    ['geode', 17, 0, -12.6],
    ['armor', -25.8, 5, 0],
    ['armor', 25.8, 5, 0],
    ['armor', -8, 9.5, 0],
    ['armor', 8, 9.5, 0],
    ['health', -7.5, 0, 3],
    ['health', 7.5, 0, -3],
    ['health', -17, 0, -17.5],
    ['health', 17, 0, 17.5],
    ['health', -6, 5, -17],
    ['health', 6, 5, 17],
    ['health', -28, 0, 11.5],
    ['health', 28, 0, -11.5],
    ['health', 0, 5, -7.5],
    ['health', 0, 5, 7.5]
  ],
  spawns: [
    [-31, 0, 13, -0.6],
    [31, 0, -13, 2.5],
    [-26, 0, -17.5, -1.9],
    [26, 0, 17.5, 1.2],
    [-5, 0, 12, 0],
    [5, 0, -12, 3.14],
    [-28, 5, -17, -1.57],
    [28, 5, 17, 1.57],
    [-31, 5, 12, 0],
    [31, 5, -12, 3.14],
    [-25, 5, 4, -0.5],
    [25, 5, -4, 2.6],
    [13, 9.5, -16.2, 1.57],
    [-13, 9.5, 16.2, -1.57],
    [-12, 0, -9, -2.36],
    [12, 0, 9, 0.79],
    [-1.5, 9.5, -16.5, -3.14],
    [1.5, 9.5, 16.5, 0]
  ]
})

// ================ Hollow Core: lekkende reactor met een blaaskoker in het hart
const O = (r0: number, r1: number, k: number) => sector(0, 0, r0, r1, k, 8)
prism(poly(0, 0, 4, 8), -0.5, 0, 'steel')
for (let k = 0; k < 8; k++) {
  prism(O(4, 9, k), -3, 0, 'floor')
  if (k % 2) {
    prism(O(9, 13.5, k), -3, -1.7, 'dark')
    prism(O(13.5, 18, k), -3, 0, 'floor')
  } else prism(O(9, 18, k), -3, 0, 'floor')
  prism(O(18, 19.6, k), -3, 17, 'wall')
  prism(O(4.9, 8, k), 4.6, 5, 'deck')
  prism(O(4.9, 7.6, k), 9.2, 9.5, 'deck')
  if (k % 4) prism(O(12.5, 18, k), 4.5, 5, 'deck')
  // splijtstaven rond de koker
  const [x, z] = corner(0, 0, 4.35, k, 8)
  prism(poly(x, z, 0.42, 8), 0, 13.5, 'dark')
  // pijlers onder de galerij
  const [u, v] = corner(0, 0, 12.9, k, 8)
  prism(poly(u, v, 0.45, 8), 0, k % 2 ? 4.5 : 4.5, 'conc')
}
prism(poly(0, 0, 19, 8), 16, 17, 'dark')
ramp2(14.6, 0, -7, 18, 5, 7, '+z', 'deck')
two(-1.6, 4.7, 7.8, 1.6, 5, 12.7, 'deck')
two(7.4, 9.2, -1.5, 14.7, 9.5, 1.5, 'deck')
two(14.6, 9, -5, 18, 9.5, 5, 'deck')
// dekking: pompen, leidingblokken, kisten
two(10.6, 0, -1.3, 12.6, 1.6, 1.3, 'green')
two(-3.4, 0, 10.4, -1.4, 1.4, 12, 'steel')
two(1, 0, 15, 4.4, 2.5, 17, 'hull')
two(-6.2, 0, 15.4, -4.6, 1.5, 17, 'yellow')
two(3.4, 5, 15.6, 5, 6.4, 17.2, 'steel')
two(-11, 5, 11.6, -9.4, 6.2, 12.8, 'conc')
two(16.2, 9.5, 3, 17.6, 10.7, 4.4, 'steel')
for (const k of [1, 3, 5, 7]) rail(0, 0, 12.62, k, 8, 5, 0.3, 1)
maak({
  id: 'hollow',
  name: 'Hollow Core',
  killY: -8,
  nav: [-18, 18, -18, 18, 15.5],
  hazards: [
    // koelbaden: ruim genomen, want alles onder de vloer is daar slijm
    ...[1, 3, 5, 7].map(k => {
      const q = [1, 1, -1, -1][(k - 1) / 2],
        u = [1, -1, -1, 1][(k - 1) / 2]
      return {
        b: [Math.min(3.4 * u, 14 * u), -4, Math.min(3.4 * q, 14 * q), Math.max(3.4 * u, 14 * u), -1.1, Math.max(3.4 * q, 14 * q)],
        dps: 35,
        t: 'slijm' as const
      }
    }),
    // splijtstaven en de ventilator in het dak
    ...Array.from({ length: 8 }, (_, k) => corner(0, 0, 4.35, k, 8)).map(([x, z]) => rond('straling', 30, x, z, 0.98, 0.7, 12.8)),
    rond('ventilator', 150, 0, 0, 3.7, 15.2, 16),
    ...kabels('hollow')
  ],
  winds: [
    {
      b: [-3.1, 0, -3.1, 3.1, 12.4, 3.1],
      v: 11,
      exits: [
        [0, 5, 6.3],
        [0, 5, -6.3],
        [6.1, 9.5, 0],
        [-6.1, 9.5, 0]
      ]
    }
  ],
  pads: [
    { p: [-6.2, 5, 14.8], to: [-2, 9.5, 5.9], apex: 12 },
    { p: [6.2, 5, -14.8], to: [2, 9.5, -5.9], apex: 12 }
  ],
  items: [
    ['singularity', 0, 5, 10.4],
    ['mega', 16.6, 9.5, 0],
    ['bigarmor', -16.6, 9.5, 0],
    ['shard', 7, 0, 0],
    ['shard', -7, 0, 0],
    ['comet', 0, 5, -10.4],
    ['longwave', 0, 5, 16.6],
    ['longwave', 0, 5, -16.6],
    ['cascade', 13.2, 0, 0],
    ['cascade', -13.2, 0, 0],
    ['payload', 8.2, 0, 15.4],
    ['payload', -8.2, 0, -15.4],
    ['geode', 11.2, 5, 11.2],
    ['tether', -11.2, 5, -11.2],
    ['armor', -8, 5, 14.4],
    ['armor', 8, 5, -14.4],
    ['armor', 4.2, 9.5, 4.2],
    ['armor', -4.2, 9.5, -4.2],
    ['health', 0, 0, 7.5],
    ['health', 0, 0, -7.5],
    ['health', 11.6, 0, 11.6],
    ['health', -11.6, 0, -11.6],
    ['health', 6.4, 5, 0],
    ['health', -6.4, 5, 0],
    ['health', 10, 9.5, 0],
    ['health', -10, 9.5, 0]
  ],
  spawns: [
    [-12.5, 0, 12, -0.8],
    [12.5, 0, -12, 2.3],
    [-2.6, 0, 14, 0],
    [2.6, 0, -14, 3.14],
    [13.2, 0, 2.8, 0.8],
    [-13.2, 0, -2.8, -2.3],
    [7.5, 5, 15.6, 1.2],
    [-7.5, 5, -15.6, -1.9],
    [-13.5, 5, 8.5, -1],
    [13.5, 5, -8.5, 2],
    [15.8, 9.5, -3, 1.57],
    [-15.8, 9.5, 3, -1.57],
    [0, 5, -7.5, -3.14],
    [0, 5, 7.5, 0],
    [-7.5, 9.5, 0, -1.57],
    [7.5, 9.5, 0, 1.57],
    [-1.5, 5, 15, 0.39],
    [1.5, 5, -15, -2.75]
  ]
})
