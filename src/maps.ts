// Alle maps met hun uitstraling. Vorm en botsing staan in level/, licht en model in public/a/<id>/
import drydock9 from '../level/drydock9.json'
import skyhook from '../level/skyhook.json'
import furnace from '../level/furnace.json'
import hollow from '../level/hollow.json'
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
  },
  {
    id: 'skyhook',
    name: 'Skyhook',
    level: skyhook as unknown as LevelData,
    look: {
      fogA: [0.004, 0.006, 0.011],
      fogB: [0.05, 0.045, 0.038],
      fogD: [0.52, 0.72, 0.46, 0.0016],
      sky: 'ruimte',
      ember: [0.75, 0.85, 1],
      embers: 0.35
    }
  },
  {
    id: 'furnace',
    name: 'Furnace Row',
    level: furnace as unknown as LevelData,
    look: {
      fogA: [0.02, 0.0135, 0.0105],
      fogB: [0.02, 0.0135, 0.0105],
      fogD: [0, 0, 0, 0.0095],
      sky: 'dicht',
      ember: [1, 0.42, 0.1],
      embers: 2.2,
      hot: [3.2, 1.5, 0.36],
      cold: [0.95, 0.16, 0.012]
    }
  },
  {
    id: 'hollow',
    name: 'Hollow Core',
    level: hollow as unknown as LevelData,
    look: {
      fogA: [0.007, 0.0165, 0.0095],
      fogB: [0.007, 0.0165, 0.0095],
      fogD: [0, 0, 0, 0.016],
      sky: 'dicht',
      ember: [0.25, 1, 0.3],
      embers: 0.8,
      hot: [0.7, 2.2, 0.5],
      cold: [0.02, 0.42, 0.06]
    }
  }
]
export const mapOf = (id: unknown): MapDef => MAPS.find(m => m.id === id) ?? MAPS[0]
