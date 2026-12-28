// Drydock 9: één bron voor botsing (spel) en beeld (Blender). Draai: node tools/level.ts
import { writeFileSync } from 'node:fs'
type B = { k: 'box' | 'ramp'; b: number[]; m: string; dir?: string; clip?: boolean; deco?: boolean; bev?: number }
const S: B[] = []
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, m: string, o: Partial<B> = {}) =>
  S.push({ k: 'box', b: [Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1)], m, ...o })
const ramp = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, dir: string, m: string) =>
  S.push({ k: 'ramp', b: [Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1)], dir, m })
// alles met 'twee' staat ook 180 graden gedraaid aan de andere kant, zodat de arena eerlijk is
const two = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, m: string, o: Partial<B> = {}) => {
  box(x0, y0, z0, x1, y1, z1, m, o)
  box(-x1, y0, -z1, -x0, y1, -z0, m, o)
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
const level = {
  name: 'Drydock 9',
  killY: -12,
  solids: S,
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
  ].map(([t, x, y, z]) => ({ t, p: [x, y, z] })),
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
    [4, 9.5, 18.5, -0.34]
  ]
}
writeFileSync(new URL('../level/drydock9.json', import.meta.url), JSON.stringify(level))
console.log(S.length, 'vormen')
