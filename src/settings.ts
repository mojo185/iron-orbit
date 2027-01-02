export type Settings = {
  name: string
  /** Voorkeur in een teamspel: 0 rood, 1 blauw */
  team: number
  skin: string
  mode: 'ffa' | 'tdm'
  teamScore: number
  mouse: number
  touch: number
  pad: number
  invert: boolean
  dead: number
  rumble: boolean
  gore: 'vol' | 'beperkt' | 'uit'
  quality: 'auto' | 'laag' | 'midden' | 'hoog'
  fov: number
  volume: number
  music: number
  voice: boolean
  /** Kreten van de personages als ze geraakt worden */
  cries: boolean
  /** Uitvoer: 5.1 als het toestel dat kan, gewoon stereo, of rondom op een koptelefoon */
  speakers: 'auto' | 'stereo' | 'kop'
  autofire: boolean
  assist: boolean
  level: number
  map: string
  bots: number
  minutes: number
  score: number
  keys: Record<PadAct, number>
  warned: boolean
}
export type PadAct = 'fire' | 'alt' | 'jump' | 'dodge' | 'next' | 'prev' | 'last' | 'wheel' | 'board' | 'menu'
export const PAD_DEFAULT: Record<PadAct, number> = {
  fire: 7,
  alt: 6,
  jump: 0,
  dodge: 1,
  next: 5,
  prev: 4,
  last: 3,
  wheel: 2,
  board: 8,
  menu: 9
}
const D: Settings = {
  name: 'Piloot ' + String(Math.floor(Math.random() * 90) + 10),
  team: 0,
  skin: 'apex',
  mode: 'ffa',
  teamScore: 50,
  mouse: 1,
  touch: 1,
  pad: 1,
  invert: false,
  dead: 0.14,
  rumble: true,
  gore: 'vol',
  quality: 'auto',
  fov: 95,
  volume: 0.8,
  music: 0.35,
  voice: true,
  cries: true,
  speakers: 'auto',
  autofire: false,
  assist: true,
  level: 1,
  map: 'drydock9',
  bots: 5,
  minutes: 10,
  score: 25,
  keys: { ...PAD_DEFAULT },
  warned: false
}
const load = (): Settings => {
  try {
    const s = JSON.parse(localStorage.getItem('iron-orbit') ?? '{}')
    return { ...D, ...s, keys: { ...PAD_DEFAULT, ...s.keys } }
  } catch {
    return { ...D }
  }
}
export const settings = load()
export const save = () => {
  try {
    localStorage.setItem('iron-orbit', JSON.stringify(settings))
  } catch {
    /* privévenster */
  }
}
