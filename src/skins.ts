// Alle personages. Model en texturen staan in public/a/skins/<id>, portretten in public/ui/skin/<id>
export type Skin = {
  id: string
  name: string
  line: string
  /** Kleur in lijsten en bij vonken */
  c: string
  /** Stem: m is een mens in een helm, k een machine; daarna de toonhoogte */
  v: ['m' | 'k', number]
}
export const SKINS: Skin[] = [
  { id: 'apex', name: 'Apex', line: 'Gladde crashhelm met gele streep', c: '#e0484c', v: ['m', 1] },
  { id: 'rivet', name: 'Rivet', line: 'Kaakimplantaat en zuigerarm', c: '#a8b0a0', v: ['m', 0.9] },
  { id: 'frame', name: 'Frame', line: 'Wighoofd en open ribbenkast', c: '#e8e2d4', v: ['k', 1] },
  { id: 'boiler', name: 'Boiler', line: 'Lasbril, schort en dikke snor', c: '#c89a5c', v: ['m', 0.84] },
  { id: 'coil', name: 'Coil', line: 'Drie groene lenzen en koelvinnen', c: '#6fe860', v: ['k', 0.88] },
  { id: 'shard', name: 'Shard', line: 'Snavelhelm met magenta vizier', c: '#ff6f9f', v: ['m', 1.1] },
  { id: 'anvil', name: 'Anvil', line: 'Zeshoekhelm met kruisvizier', c: '#7f9fd6', v: ['m', 0.88] },
  { id: 'vect', name: 'Vect', line: 'Spleetvizier, vinnen en kuitstuwers', c: '#48e0d2', v: ['k', 1.12] },
  { id: 'node', name: 'Node', line: 'Klokhelm met violette vizierband', c: '#b48aff', v: ['k', 0.95] },
  { id: 'prism', name: 'Prism', line: 'Hoekige prismahelm en kraagvinnen', c: '#ffc04a', v: ['k', 1.06] },
  { id: 'vex', name: 'Vex', line: 'Gehoornd masker en peeskabels', c: '#ff66b4', v: ['m', 0.8] },
  { id: 'orbis', name: 'Orbis', line: 'Zwevend oog in een glazen bol', c: '#f0c060', v: ['k', 1.2] },
  { id: 'spore', name: 'Spore', line: 'Schimmelkap en lichtende sporen', c: '#ff8f62', v: ['m', 0.76] },
  { id: 'probe', name: 'Probe', line: 'Druksuit met cilinderhelm', c: '#e0b050', v: ['m', 1.04] },
  { id: 'breaker', name: 'Breaker', line: 'Sloper met enorme schouders', c: '#ff6a4a', v: ['m', 0.8] },
  { id: 'breaker2', name: 'Breaker Lasser', line: 'Laskap, kettingen en brandstoftanks', c: '#ff6a4a', v: ['m', 0.86] },
  { id: 'breaker3', name: 'Breaker Duiker', line: 'Gekooide helm en koelroosters', c: '#ff6a4a', v: ['m', 0.78] },
  { id: 'relay', name: 'Relay', line: 'Jager met gebarsten zwart vizier', c: '#6fb9ff', v: ['m', 1.06] },
  { id: 'relay2', name: 'Relay Zender', line: 'Zendrugzak, antennes en mantel', c: '#6fb9ff', v: ['m', 1] },
  { id: 'relay3', name: 'Relay Kap', line: 'Halve kap en rugbatterij', c: '#6fb9ff', v: ['m', 1.12] }
]
const BY = new Map(SKINS.map(s => [s.id, s]))
export const skinOf = (id: unknown): Skin => BY.get(String(id)) ?? SKINS[0]
/** n verschillende skins, liefst geen die al in gebruik zijn */
export function pickSkins(n: number, used: Iterable<string>, rnd = Math.random): string[] {
  const u = new Set(used),
    a = SKINS.map(s => ({ id: s.id, k: rnd() + (u.has(s.id) ? 1 : 0) })).sort((a, b) => a.k - b.k)
  return Array.from({ length: n }, (_, i) => a[i % a.length].id)
}
