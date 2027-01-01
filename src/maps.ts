// Alle maps met hun uitstraling. Vorm en botsing staan in level/, licht en model in public/a/<id>/
import drydock9 from '../level/drydock9.json'
import type { LevelData } from './sim/collide.ts'
import type { V3 } from './sim/math.ts'
export type Look = {
  /** Mist: gewone kleur, kleur naar het licht toe, en de richting van dat licht met de dichtheid */
  fogA: V3
  fogB: V3
  fogD: [number, number, number, number]
  /** dok: Saturnus door de opening met lichtbundels; ruimte: rondom open; dicht: geen lucht te zien */
  sky: 'dok' | 'ruimte' | 'dicht'
  /** Kleur van zwevende vonken en hoeveel daarvan */
  ember: V3
  embers: number
  /** Kleuren van de vloeistof: kern en rand */
  hot?: V3
  cold?: V3
}
export type MapDef = { id: string; name: string; level: LevelData; look: Look }
export const MAPS: MapDef[] = [
  {
    id: 'drydock9',
    name: 'Drydock 9',
    level: drydock9 as unknown as LevelData,
    look: {
      fogA: [0.006, 0.0085, 0.013],
      fogB: [0.075, 0.064, 0.054],
      fogD: [1, 0, 0, 0.0075],
      sky: 'dok',
      ember: [1, 0.42, 0.1],
      embers: 1
    }
  }
]
export const mapOf = (id: unknown): MapDef => MAPS.find(m => m.id === id) ?? MAPS[0]
