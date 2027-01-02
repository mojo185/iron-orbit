// Verdeelt een geluid over de luidsprekers. Hoek in radialen: 0 is recht vooruit, positief is rechts
/** Volgorde overal in het spel: links, rechts, midden, links achter, rechts achter */
export const SPEAKERS = [-30, 30, 0, -110, 110].map(a => (a * Math.PI) / 180)
/** Dezelfde luidsprekers op volgorde in de kring, met de klok mee vanaf links achter */
const RING = [3, 0, 2, 1, 4]
const TAU = Math.PI * 2
const up = (a: number) => ((a % TAU) + TAU) % TAU
export type Mix = [number, number, number, number, number]
/** near: 0 is ver weg (scherpe richting), 1 is vlakbij (rondom) */
export const pan = (az: number, near: number, surround: boolean): Mix => {
  const g: Mix = [0, 0, 0, 0, 0]
  if (!surround) {
    const x = (Math.sin(az) * 0.85 * (1 - near) + 1) * (Math.PI / 4),
      back = Math.cos(az) < 0 ? 1 + Math.cos(az) * 0.25 : 1
    g[0] = Math.cos(x) * back
    g[1] = Math.sin(x) * back
    return g
  }
  for (let i = 0; i < 5; i++) {
    const a = SPEAKERS[RING[i]],
      w = up(SPEAKERS[RING[(i + 1) % 5]] - a),
      d = up(az - a)
    if (d >= w) continue
    // gelijke sterkte tussen de twee luidsprekers waar het geluid tussen zit
    const t = ((d / w) * Math.PI) / 2
    g[RING[i]] = Math.cos(t)
    g[RING[(i + 1) % 5]] = Math.sin(t)
    break
  }
  if (near > 0) for (let i = 0; i < 5; i++) g[i] = Math.sqrt(g[i] * g[i] * (1 - near) + near / 5)
  return g
}
/** Toonhoogte van iets dat langskomt: v is de snelheid langs de lijn naar het oor, positief is naar je toe.
 * De geluidssnelheid is bewust laag gekozen, zodat een raket van 30 m/s hoorbaar omlaag zakt als hij voorbij is */
export const doppler = (v: number, c = 130) => c / (c - Math.max(-60, Math.min(60, v)))
