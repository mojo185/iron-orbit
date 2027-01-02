// Het toneel: arena, personages, wapen in beeld, losse delen en nabewerking
import * as T from 'three'
import type { Assets, MapAssets, Model } from './assets.ts'
import { skinOf } from '../skins.ts'
import { Fx, type U, WCOL } from './fx.ts'
import { GpuTimer } from './pace.ts'
import { type PilotKit, type PoseIn, Poser, PIECES, limbBones, makeKit } from './pilot.ts'
import * as S from './shaders.ts'
import { type Collider, type Hazard, type LevelData, LIQUID } from '../sim/collide.ts'
import { type Harm, FALL, K, type Part, W, WEAPONS } from '../sim/world.ts'
import type { V3 } from '../sim/math.ts'
import type { Look } from '../maps.ts'
export type Quality = 0 | 1 | 2
export type Gore = 'vol' | 'beperkt' | 'uit'
type Mat = T.ShaderMaterial
/** Van dit personage zijn de handen van dichtbij uitgewerkt; de andere skins lenen ze in hun eigen kleur */
const HANDS = 'relay'
/** Lakkleur van rood en blauw */
const TEAM: V3[] = [
  [0.58, 0.035, 0.016],
  [0.028, 0.14, 0.72]
]
const V = T.Vector3
type Actor = {
  id: number
  team: number
  /** Gevraagd personage; kit is wat er nu staat, want ophalen kan even duren */
  skin: string
  kit: PilotKit
  poser: Poser
  mesh: T.Mesh
  gun: T.Mesh
  gunI: number
  mat: Mat
  gmat: Mat
  stumps: T.Mesh[]
  dead: number
  fall: V3
  cut: Part[]
  hidden: boolean
  recoil: number
  land: number
  blood: number
  root: T.Matrix4
  vel: V3
  lastG: number
  flash: number
  seen: boolean
  burn: V3 | null
}
type Gib = {
  m: T.Mesh
  v: T.Vector3
  w: T.Vector3
  q: T.Quaternion
  p: T.Vector3
  c: T.Vector3
  r: number
  t: number
  rest: number
  trail: number
  mat: Mat
  life: number
  /** Nagloeiende kleur van een brandwond */
  glow?: V3
}
export type FrameActor = {
  id: number
  /** 0 rood, 1 blauw, -1 buiten een teamspel */
  team: number
  skin: string
  pos: V3
  yaw: number
  pitch: number
  vel: V3
  ground: boolean
  wep: number
  alive: boolean
  health: number
  protect: number
}
/** Kleur van de haze: wit voor de gewone wapens, anders de kleur van wat er ligt */
const HAZE: Record<string, V3> = {
  wit: [0.62, 0.66, 0.7],
  comet: [1, 0.07, 0.035],
  cascade: [1, 0.07, 0.34],
  payload: [0.95, 0.68, 0.04],
  tether: [0.36, 0.14, 1],
  geode: [0.05, 0.85, 0.16],
  singularity: [1, 0.42, 0.05],
  health: [0.08, 0.8, 0.28],
  mega: [0.08, 0.9, 0.3],
  armor: [0.22, 0.5, 0.95],
  bigarmor: [0.22, 0.5, 0.95]
}
export class Stage {
  r: T.WebGLRenderer
  scene = new T.Scene()
  cam = new T.PerspectiveCamera(90, 1, 0.05, 900)
  fpCam = new T.PerspectiveCamera(52, 1, 0.01, 10)
  A: Assets
  fx: Fx
  uni: U
  q: Quality
  col: Collider
  gore: Gore = 'vol'
  LP = [0, 1, 2, 3].map(() => new T.Vector4(0, -99, 0, 1))
  LC = [0, 1, 2, 3].map(() => new V())
  caps = [0, 1, 2, 3, 4, 5].map(() => new T.Vector4())
  actors = new Map<number, Actor>()
  kits = new Map<string, PilotKit>()
  private loading = new Map<string, Promise<void>>()
  gibs: Gib[] = []
  crane!: T.Mesh
  craneAmb = amb6()
  /** De gekozen map: model, licht en uitstraling */
  M!: MapAssets
  look!: Look
  level!: LevelData
  private world = new T.Group()
  private wu: U
  private craneMat: Mat
  /** Uitbarstingen die met de klok meelopen */
  private jets: { z: Hazard; u: { value: number }; c: V3 }[] = []
  items: T.Object3D[] = []
  itemMats: Mat[] = []
  projs = new Map<number, { o: T.Object3D; kind: number; p: V3; v: V3; t: number; hover: boolean; next: number }>()
  /** Gespannen kabels van de Tether, per speler */
  hooks = new Map<number, V3>()
  fp: {
    group: T.Group
    arms: T.Mesh
    gun: T.Mesh
    poser: Poser
    mat: Mat
    gmat: Mat
    wep: number
    sw: number
    kick: number
    bob: number
    skin: string
    team: number
    swayX: number
    swayY: number
    light: T.Object3D | null
  }
  hdr!: T.WebGLRenderTarget
  bl: T.WebGLRenderTarget[] = []
  post: Record<string, Mat>
  tri: T.Mesh
  pscene = new T.Scene()
  pcam = new T.Camera()
  scale = 1
  hurt = 0
  low = 0
  shake = 0
  flash: V3 = [0, 0, 0]
  time = 0
  W = 1
  H = 1
  flesh: { a: T.Texture; b: T.Texture; stump: T.BufferGeometry; chunk: T.BufferGeometry }
  timer: GpuTimer
  /** Klaargezette materialen voor losse delen; nieuw maken midden in een gevecht geeft een hapering */
  pool: Mat[] = []
  small = false
  maxGibs: number
  zoom = 0
  glowGeo = new T.SphereGeometry(1, 12, 8)
  blobT = 0
  constructor(r: T.WebGLRenderer, A: Assets, col: Collider, q: Quality, first: string, model: Model, relay: Model) {
    this.r = r
    this.A = A
    this.q = q
    this.col = col
    this.maxGibs = q > 1 ? 40 : q ? 18 : 12
    r.autoClear = false
    r.info.autoReset = false
    this.timer = new GpuTimer(r.getContext() as WebGL2RenderingContext)
    this.small = smallHdr(r)
    this.uni = {
      tEnv: { value: null },
      uLP: { value: this.LP },
      uLC: { value: this.LC },
      uFogA: { value: new V() },
      uFogB: { value: new V() },
      uFogD: { value: new T.Vector4() },
      uExp: { value: 2 },
      uT: { value: 0 }
    }
    // ---- arena: één materiaal; model en lichtkaart komen per map in setMap
    const wu = (this.wu = {
      ...this.uni,
      tA: { value: A.tA },
      tB: { value: A.tB },
      tL: { value: null },
      tD: { value: null },
      tN: { value: A.noise },
      uCap: { value: this.caps },
      uAmb: { value: [] as T.Vector3[] }
    })
    this.partMat = [this.mat(S.WORLD_VS, S.WORLD_FS, wu), this.mat(S.WORLD_VS, S.WORLD_FS, wu, { LEEG: '' })]
    this.craneMat = this.mat(S.WORLD_VS, S.WORLD_FS, { ...wu, uAmb: { value: this.craneAmb } }, { DYN: '' })
    this.scene.add(this.world)
    this.fx = new Fx(this.scene, this.uni, A.noise, q)
    const la = amb6()
    this.fx.lum = p => {
      this.ambient(p[0], p[1] + 0.4, p[2], la)
      return (
        0.62 * Math.min(1.6, 0.06 + (la[2].x * 0.3 + la[2].y * 0.6 + la[2].z * 0.1) * 0.8 + (la[0].y + la[1].y + la[4].y + la[5].y) * 0.05)
      )
    }
    this.flesh = fleshKit()
    // ---- eigen wapen en armen
    this.addKit(first, model)
    if (first !== HANDS) this.addKit(HANDS, relay)
    const own = this.kit(first),
      fpm = this.modelMat(own.model.a, own.model.b, true, true),
      fgm = this.modelMat(A.guns[0].a, A.guns[0].b, false, true),
      arms = new T.Mesh(own.arms, fpm),
      gun = new T.Mesh(A.guns[0].geo, fgm),
      group = new T.Group()
    arms.frustumCulled = gun.frustumCulled = false
    gun.matrixAutoUpdate = false
    // eerst getekend en vooraan in de diepte: wat achter het wapen zit hoeft dan niet berekend te worden
    arms.renderOrder = gun.renderOrder = -1
    group.matrixAutoUpdate = false
    group.add(arms, gun)
    this.scene.add(group)
    this.fp = {
      group,
      arms,
      gun,
      poser: new Poser(own.model.rig!),
      mat: fpm,
      gmat: fgm,
      wep: 0,
      sw: 1,
      kick: 0,
      bob: 0,
      skin: first,
      team: -1,
      swayX: 0,
      swayY: 0,
      light: null
    }
    const fam = amb6()
    fpm.uniforms.uTint.value.set(0.6, 0.6, 0.62, 1)
    fpm.uniforms.uAmb.value = fam
    fgm.uniforms.uAmb.value = fam
    this.setSelf(first, -1)
    this.tri = new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)))
    this.tri.frustumCulled = false
    this.pscene.add(this.tri)
    const pm = (fs: string, u: U, o = {}) =>
      new T.ShaderMaterial({
        glslVersion: T.GLSL3,
        uniforms: u as Record<string, T.IUniform>,
        vertexShader: S.POST_VS,
        fragmentShader: fs,
        depthTest: false,
        depthWrite: false,
        ...o
      })
    const px = () => ({ value: new T.Vector2() })
    this.post = {
      down: pm(S.DOWN_FS, { t: { value: null }, px: px(), th: { value: 0 } }),
      up: pm(
        S.UP_FS,
        { t: { value: null }, px: px(), k: { value: 1 } },
        { transparent: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor }
      ),
      final: pm(S.FINAL_FS, {
        t: { value: null },
        tB: { value: null },
        px: px(),
        uT: { value: 0 },
        uHurt: { value: 0 },
        uLow: { value: 0 },
        uSharp: { value: 0.14 },
        uBloom: { value: 0.5 },
        uZoom: { value: 0 },
        uFlash: { value: new V() }
      })
    }
  }
  /** Wisselt de arena: oude vormen en lichtkaarten weg, nieuwe erin */
  setMap(M: MapAssets, level: LevelData, look: Look, col: Collider) {
    const old = this.M as MapAssets | undefined,
      A = this.A,
      keep = new Set<T.BufferGeometry>(A.guns.map(g => g.geo))
    this.world.traverse(o => {
      const m = o as T.Mesh
      if (m.geometry && !keep.has(m.geometry)) m.geometry.dispose()
      const t = m.material as Mat | undefined
      if (t?.dispose && !this.partMat.includes(t) && t !== this.craneMat && t !== this.st) t.dispose()
    })
    this.world.clear()
    this.parts = []
    this.items = []
    this.itemMats = []
    this.jets = []
    this.hazeK.fill(0)
    if (old) for (const t of [old.lm, old.dir, old.env]) t.dispose()
    this.M = M
    this.look = look
    this.level = level
    this.col = col
    this.uni.tEnv.value = M.env
    ;(this.uni.uFogA.value as T.Vector3).set(...look.fogA)
    ;(this.uni.uFogB.value as T.Vector3).set(...look.fogB)
    ;(this.uni.uFogD.value as T.Vector4).set(...look.fogD)
    this.wu.tL.value = M.lm
    this.wu.tD.value = M.dir
    this.r.initTexture(M.lm)
    this.r.initTexture(M.dir)
    // in stukken geknipt zodat onzichtbare delen niet worden getekend
    for (const g of chunks(M.arena, 15)) {
      const m = new T.Mesh(g, this.partMat[0])
      m.matrixAutoUpdate = false
      this.world.add(m)
      this.parts.push(m)
    }
    this.crane = new T.Mesh(M.crane ?? new T.BufferGeometry(), this.craneMat)
    this.crane.frustumCulled = false
    this.crane.visible = !!M.crane
    this.world.add(this.crane)
    if (look.sky === 'dok') this.shafts()
    if (look.sky !== 'dicht') this.sky(look.sky === 'ruimte')
    this.lamps()
    this.hazes(level)
    this.liquids(level, look)
    // ---- spullen
    const mint = [0.05, 0.55, 0.2],
      white = [0.5, 0.62, 0.8]
    for (const it of level.items) {
      const g = new T.Group(),
        wi = WEAPONS.findIndex(w => w.id === it.t)
      g.position.set(it.p[0], it.p[1] + (wi > 0 ? 0.85 : 0.62), it.p[2])
      if (wi > 0) {
        const m = this.modelMat(A.guns[wi].a, A.guns[wi].b)
        m.uniforms.uLift.value = 0.22
        const o = new T.Mesh(A.guns[wi].geo, m)
        const b = A.guns[wi].geo.boundingBox!
        o.position.set(-(b.min.x + b.max.x) / 2, 0, 0)
        o.scale.setScalar(1)
        g.add(o)
        this.itemMats.push(m)
      } else {
        const m = this.kitMat(it.t.includes('armor') ? white : mint)
        for (const geo of kitGeo(it.t)) g.add(new T.Mesh(geo.g, geo.glow ? m : this.steel()))
        this.itemMats.push(m)
      }
      const am = amb6()
      this.ambient(it.p[0], it.p[1] + 1, it.p[2], am)
      g.traverse(o => {
        const m = (o as T.Mesh).material as Mat
        if (m?.uniforms?.uAmb) m.uniforms.uAmb.value = am
      })
      this.world.add(g)
      this.items.push(g)
    }
  }
  private sky(open: boolean) {
    const A = this.A,
      sky = new T.Mesh(
        new T.PlaneGeometry(520, 340),
        new T.ShaderMaterial({
          glslVersion: T.GLSL3,
          uniforms: { t: { value: A.saturn }, uExp: this.uni.uExp },
          vertexShader: S.SKY_VS,
          fragmentShader: S.SKY_FS,
          depthWrite: false,
          side: T.DoubleSide,
          transparent: open,
          blending: open ? T.AdditiveBlending : T.NormalBlending
        })
      )
    const uv = sky.geometry.attributes.uv
    for (let i = 0; i < 4; i++) uv.setY(i, 1 - uv.getY(i))
    if (open) {
      sky.position.set(-330, 130, -260)
      sky.lookAt(0, 0, 0)
    } else {
      sky.position.set(420, 52, -30)
      sky.rotation.y = -Math.PI / 2
    }
    sky.renderOrder = 0
    sky.frustumCulled = false
    this.world.add(sky)
    if (!open) return
    // sterren rondom en Titan eronder
    const P: number[] = [],
      B: number[] = []
    let s = 7
    const rnd = () => (s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff
    for (let i = 0; i < 1900; i++) {
      const y = rnd() * 1.5 - 0.5,
        a = rnd() * 6.2832,
        k = Math.sqrt(Math.max(0, 1 - y * y))
      P.push(Math.cos(a) * k * 400, y * 400, Math.sin(a) * k * 400)
      B.push(Math.pow(rnd(), 3))
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3))
    g.setAttribute('aS', new T.Float32BufferAttribute(B, 1))
    const far = (vs: string, fs: string, u: U) =>
        new T.ShaderMaterial({
          glslVersion: T.GLSL3,
          uniforms: { uExp: this.uni.uExp, ...u } as Record<string, T.IUniform>,
          vertexShader: vs,
          fragmentShader: fs,
          depthWrite: false
        }),
      stars = new T.Points(g, far(S.STAR_VS, S.STAR_FS, {}))
    stars.renderOrder = -0.5
    stars.frustumCulled = false
    const moon = new T.Mesh(
      new T.SphereGeometry(1, 64, 40),
      far(S.MOON_VS, S.MOON_FS, { tN: { value: A.noise }, uSun: { value: new V(0.52, 0.72, 0.46).normalize() } })
    )
    moon.scale.setScalar(3000)
    moon.position.set(350, -3065, -420)
    moon.renderOrder = 0.5
    moon.frustumCulled = false
    this.world.add(stars, moon)
  }
  /** Lavagoot of koelbad, en de stralen van een uitbarsting */
  private liquids(level: LevelData, look: Look) {
    const hot = { value: new V(...(look.hot ?? [1, 1, 1])) },
      cold = { value: new V(...(look.cold ?? [1, 1, 1])) },
      P: number[] = [],
      I: number[] = []
    for (const z of level.hazards ?? []) {
      const [x0, y0, z0, x1, y1, z1] = z.b
      if (z.t !== 'uitbarsting' && !LIQUID(z)) continue
      if (z.t !== 'uitbarsting') {
        const n = P.length / 3,
          y = y1 - 0.12
        P.push(x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0)
        I.push(n, n + 1, n + 2, n, n + 2, n + 3)
        continue
      }
      const g = new T.BufferGeometry(),
        p: number[] = [],
        a: number[] = [],
        s: number[] = [],
        ix: number[] = []
      for (let i = 0; i < 16; i++) {
        const r = (i * 0.618) % 1,
          x = x0 + 0.5 + (x1 - x0 - 1) * ((i * 0.387) % 1),
          c = z0 + 0.8 + (z1 - z0 - 1.6) * r
        for (let j = 0; j <= 4; j++)
          for (const q of [-1, 1]) {
            p.push(q, j / 4, 0)
            a.push(x, Math.max(y0, -1.3), c)
            s.push(7 + ((i * 0.71) % 1) * 6.5, (i * 0.449) % 1)
          }
        for (let j = 0; j < 4; j++) {
          const o = i * 10 + j * 2
          ix.push(o, o + 1, o + 3, o, o + 3, o + 2)
        }
      }
      g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
      g.setAttribute('aP', new T.Float32BufferAttribute(a, 3))
      g.setAttribute('aS', new T.Float32BufferAttribute(s, 2))
      g.setIndex(ix)
      const u = { value: 0 },
        m = new T.Mesh(g, this.airMat(S.JET_VS, S.JET_FS, { uK: u, uHot: hot, uCold: cold }, {}))
      m.renderOrder = 4
      m.frustumCulled = false
      this.world.add(m)
      this.jets.push({ z, u, c: [(x0 + x1) / 2, 3, (z0 + z1) / 2] })
    }
    if (!I.length) return
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3))
    g.setIndex(I)
    this.world.add(new T.Mesh(g, this.mat(S.LIQ_VS, S.LIQ_FS, { ...this.uni, tN: { value: this.A.noise }, uHot: hot, uCold: cold })))
  }
  private stepJets(dt: number, eye: V3) {
    for (const j of this.jets) {
      const k = this.col.hazard(j.z, this.col.time),
        want = k === 2 ? 1 : k === 1 ? 0.1 + 0.06 * Math.sin(this.time * 17) : 0
      j.u.value += (want - j.u.value) * Math.min(1, dt * (k === 2 ? 9 : 5))
      if (j.u.value < 0.03) continue
      const d = Math.hypot(j.c[0] - eye[0], j.c[2] - eye[2])
      if (Math.random() < dt * 14) {
        const s = k === 2 ? 1 : 0.35
        this.fx.light([j.c[0], k === 2 ? 3.5 : 0.4, j.c[2] + (Math.random() - 0.5) * 5], [9 * s, 3.6 * s, 0.7 * s], k === 2 ? 17 : 8, 0.16)
      }
      if (k === 2 && Math.random() < dt * [16, 30, 50][this.q])
        this.fx.sparks(
          [j.c[0] + (Math.random() - 0.5) * 4, 1 + Math.random() * 5, j.c[2] + (Math.random() - 0.5) * 7],
          [0, 1, 0],
          [1, 0.5, 0.15],
          5,
          9
        )
      if (k === 2 && d < 16) this.shake = Math.max(this.shake, 0.55 * (1 - d / 16))
    }
  }
  mat(vs: string, fs: string, u: U, defines: Record<string, string> = {}): Mat {
    return new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      uniforms: u as Record<string, T.IUniform>,
      vertexShader: vs,
      fragmentShader: fs,
      defines
    })
  }
  modelMat(a: T.Texture, b: T.Texture, skin = false, fp = false): Mat {
    return this.mat(
      S.MODEL_VS,
      S.MODEL_FS,
      {
        ...this.uni,
        tA: { value: a },
        tB: { value: b },
        uAmb: { value: amb6() },
        uGlow: { value: new V() },
        uTint: { value: new T.Vector4(1, 1, 1, 1) },
        uTeam: { value: new T.Vector4(0, 0, 0, 0) },
        uBlood: { value: 0 },
        uFade: { value: 0 },
        uEm: { value: 3.2 },
        uLift: { value: 0.045 },
        ...(skin ? { uB: { value: [] } } : {}),
        ...(fp ? { uFP: { value: this.fpCam.projectionMatrix } } : {})
      },
      { ...(skin ? { SKIN: '' } : {}), ...(fp ? { FP: '' } : { FADE: '' }) }
    )
  }
  /** Materiaal voor een los deel: uit de voorraad, met de beginwaarden terug */
  loose(a: T.Texture, b: T.Texture, lift = 0.045, em = 3.2): Mat {
    const m = this.pool.pop() ?? this.modelMat(a, b),
      u = m.uniforms
    // eigen lichtwaarden terug; een deel en zijn breukvlak delen ze zolang ze in gebruik zijn
    u.uAmb.value = m.userData.amb ??= u.uAmb.value
    u.uTint.value.set(1, 1, 1, 1)
    u.uTeam.value.set(0, 0, 0, 0)
    u.uGlow.value.set(0, 0, 0)
    u.tA.value = a
    u.tB.value = b
    u.uBlood.value = u.uFade.value = 0
    u.uLift.value = lift
    u.uEm.value = em
    return m
  }
  private solid = new Map<string, T.Texture>()
  px(r: number, g: number, b: number, a: number) {
    const k = [r, g, b, a].join()
    let t = this.solid.get(k)
    if (!t) {
      t = new T.DataTexture(new Uint8Array([r * 255, g * 255, b * 255, a * 255]), 1, 1)
      t.needsUpdate = true
      this.solid.set(k, t)
    }
    return t
  }
  private st?: Mat
  steel() {
    return (this.st ??= this.modelMat(this.px(0.16, 0.165, 0.17, 0), this.px(0.5, 0.5, 0.42, 0.8)))
  }
  kitMat(c: number[]) {
    const m = this.modelMat(this.px(c[0], c[1], c[2], 0.8), this.px(0.5, 0.5, 0.35, 0.1))
    m.uniforms.uEm.value = 2.6
    return m
  }
  shafts() {
    // lichtbundels door de dokopening
    const P: number[] = [],
      Uv: number[] = [],
      I: number[] = [],
      d = [-60, -27, 16]
    for (let k = 0; k < 9; k++) {
      const z = -11.5 + k * 2.7,
        n = P.length / 3,
        L = 0.52
      for (const [y, u] of [
        [2.5, 0],
        [14, 0],
        [14, 1],
        [2.5, 1]
      ]) {
        P.push(30 + d[0] * u * L, y + d[1] * u * L, z + d[2] * u * L)
        Uv.push(u, (y - 2.5) / 11.5)
      }
      I.push(n, n + 1, n + 2, n, n + 2, n + 3)
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(Uv, 2))
    g.setIndex(I)
    const m = new T.Mesh(
      g,
      new T.ShaderMaterial({
        glslVersion: T.GLSL3,
        uniforms: { tN: { value: this.A.noise }, uT: this.uni.uT, uExp: this.uni.uExp } as Record<string, T.IUniform>,
        vertexShader: S.SHAFT_VS,
        fragmentShader: S.SHAFT_FS,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.OneFactor
      })
    )
    m.renderOrder = 2
    m.frustumCulled = false
    this.world.add(m)
  }
  private airMat(vs: string, fs: string, more: U, o: Partial<T.ShaderMaterialParameters>) {
    return new T.ShaderMaterial({
      glslVersion: T.GLSL3,
      uniforms: { tN: { value: this.A.noise }, uT: this.uni.uT, uExp: this.uni.uExp, ...more } as Record<string, T.IUniform>,
      vertexShader: vs,
      fragmentShader: fs,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
      ...o
    })
  }
  /** Zichtbaar licht onder lampen en ramen: kegels uit lamps.json, samen één tekenopdracht */
  private lamps() {
    const P: number[] = [],
      N: number[] = [],
      C: number[] = [],
      H: number[] = [],
      I: number[] = [],
      n = 14
    for (const q of this.M.lamps.cones) {
      const v = (i: number) => new V(q[i], q[i + 1], q[i + 2]),
        [a, u, w, b, u2, w2] = [0, 3, 6, 9, 12, 15].map(v),
        o = P.length / 3,
        at = (c: T.Vector3, x: T.Vector3, y: T.Vector3, t: number) =>
          c.clone().addScaledVector(x, Math.cos(t)).addScaledVector(y, Math.sin(t))
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * Math.PI * 2,
          p0 = at(a, u, w, t),
          p1 = at(b, u2, w2, t),
          nn = at(new V(), u2, w2, t + 0.01)
            .sub(at(new V(), u2, w2, t - 0.01))
            .cross(p1.clone().sub(p0))
            .normalize()
        for (const [p, h] of [
          [p0, 0],
          [p1, 1]
        ] as const) {
          P.push(p.x, p.y, p.z)
          N.push(nn.x, nn.y, nn.z)
          C.push(q[18], q[19], q[20], q[21])
          H.push(h, q[22])
        }
        if (i < n) I.push(o + i * 2, o + i * 2 + 1, o + i * 2 + 3, o + i * 2, o + i * 2 + 3, o + i * 2 + 2)
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(N, 3))
    g.setAttribute('aC', new T.Float32BufferAttribute(C, 4))
    g.setAttribute('aH', new T.Float32BufferAttribute(H, 2))
    g.setIndex(I)
    const m = new T.Mesh(g, this.airMat(S.CONE_VS, S.CONE_FS.replace('FLICK', S.FLICK), {}, { side: T.BackSide }))
    m.renderOrder = 2
    m.frustumCulled = false
    this.world.add(m)
  }
  /** Stukken van de arena; elk beeld van dichtbij naar ver getekend, zodat bedekte punten niet worden berekend */
  parts: T.Mesh[] = []
  /** Met en zonder spelerschaduwen: stukken zonder spelers in de buurt slaan die berekening over */
  private partMat: Mat[] = []
  /** Sterkte van de haze per oppakpunt; dooft als het voorwerp weg is */
  hazeK = new Float32Array(32)
  private hazes(level: LevelData) {
    const P: number[] = [],
      A: number[] = [],
      C: number[] = [],
      I: number[] = []
    level.items.forEach((it, i) => {
      const c = HAZE[it.t] ?? HAZE.wit,
        r = it.t === 'singularity' ? 1.35 : it.t === 'mega' || it.t === 'bigarmor' ? 1.15 : it.t === 'health' || it.t === 'armor' ? 0.68 : 1
      for (const z of [0, 1]) {
        const n = P.length / 3
        for (const [x, y] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1]
        ]) {
          P.push(x, y, z)
          A.push(it.p[0], it.p[1], it.p[2], i)
          C.push(c[0], c[1], c[2], r)
        }
        I.push(n, n + 1, n + 2, n, n + 2, n + 3)
      }
    })
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3))
    g.setAttribute('aP', new T.Float32BufferAttribute(A, 4))
    g.setAttribute('aC', new T.Float32BufferAttribute(C, 4))
    g.setIndex(I)
    const m = new T.Mesh(g, this.airMat(S.HAZE_VS, S.HAZE_FS, { uK: { value: this.hazeK } }, { blendDst: T.OneMinusSrcAlphaFactor }))
    m.renderOrder = 3
    m.frustumCulled = false
    this.world.add(m)
  }
  /** Licht op een plek in de lucht: acht peilpunten gemengd */
  ambient(x: number, y: number, z: number, out: T.Vector3[]) {
    const { G, d } = this.M.probe,
      c = (v: number, n: number) => Math.max(0, Math.min(n - 1.001, v)),
      fx = c((x - G.x0) / G.dx, G.nx),
      fy = c((y - G.y0) / G.dy, G.ny),
      fz = c((z - G.z0) / G.dz, G.nz),
      ix = Math.floor(fx),
      iy = Math.floor(fy),
      iz = Math.floor(fz)
    for (const o of out) o.set(0, 0, 0)
    let W = 0
    for (let k = 0; k < 8; k++) {
      const a = k & 1,
        b = (k >> 1) & 1,
        e = k >> 2,
        w0 = (a ? fx - ix : 1 - fx + ix) * (b ? fy - iy : 1 - fy + iy) * (e ? fz - iz : 1 - fz + iz),
        i = (((iy + b) * G.nz + iz + e) * G.nx + ix + a) * 18
      let s = 0
      for (let j = 0; j < 18; j++) s += d[i + j]
      const w = w0 * (s < 0.02 ? 0.02 : 1)
      W += w
      for (let f = 0; f < 6; f++) {
        out[f].x += d[i + f * 3] * w
        out[f].y += d[i + f * 3 + 1] * w
        out[f].z += d[i + f * 3 + 2] * w
      }
    }
    if (W > 1e-4) for (const o of out) o.multiplyScalar(1 / W)
  }
  resize(w: number, h: number, dpr: number) {
    this.W = Math.round(w * dpr)
    this.H = Math.round(h * dpr)
    this.r.setPixelRatio(1)
    this.r.setSize(this.W, this.H, false)
    this.targets()
  }
  /** Rekenbeeld en gloedbeelden. De gloed houdt een vaste maat, dus bij een andere rekenschaal verandert maar één beeld */
  targets(bloom = true) {
    const w = Math.max(64, Math.round((this.W * this.scale) / 8) * 8),
      h = Math.max(64, Math.round(this.H * this.scale)),
      // 11-11-10 bits kommagetallen: half zoveel geheugenverkeer als 16 bits per kleur, het grootste knelpunt op telefoons
      fmt = this.small
        ? { type: T.UnsignedInt101111Type, format: T.RGBFormat, internalFormat: 'R11F_G11F_B10F' as const }
        : { type: T.HalfFloatType, format: T.RGBAFormat }
    if (this.hdr?.width !== w || this.hdr.height !== h || this.hdr.samples !== [0, 2, 4][this.q]) {
      this.hdr?.dispose()
      this.hdr = new T.WebGLRenderTarget(w, h, {
        ...fmt,
        samples: [0, 2, 4][this.q],
        depthBuffer: true,
        // diepte is na het tekenen niet meer nodig en hoeft dus niet naar het geheugen
        resolveDepthBuffer: false,
        storeMultisampledDepthBuffer: false
      })
    }
    if (!bloom) return
    this.bl.forEach(b => b.dispose())
    this.bl = []
    let bw = this.W >> 1,
      bh = this.H >> 1
    const n = this.q ? 5 : 4
    for (let i = 0; i < n; i++) {
      this.bl.push(new T.WebGLRenderTarget(Math.max(2, bw), Math.max(2, bh), { ...fmt, depthBuffer: false }))
      bw >>= 1
      bh >>= 1
    }
  }
  /** Zet alle modellen, texturen en materialen op de videokaart door ze één keer te tekenen */
  prewarm() {
    const g = new T.Group(),
      A = this.A,
      add = (geo: T.BufferGeometry, m: Mat) => {
        const o = new T.Mesh(geo, m)
        o.frustumCulled = false
        g.add(o)
      }
    for (const t of [A.tA, A.tB, A.saturn, A.noise, ...[...A.guns, ...[...this.kits.values()].map(k => k.model)].flatMap(m => [m.a, m.b])])
      this.r.initTexture(t)
    const mats: Mat[] = []
    for (let i = 0; i < this.maxGibs * 2 + 12; i++) mats.push(this.fleshMat())
    const next = () => mats[g.children.length % mats.length]
    for (const m of mats) add(this.flesh.stump, m)
    for (const k of this.kits.values()) {
      for (const p of [...k.pieces, ...Object.values(k.limbs)]) add(p.geo, next())
      add(k.arms, next())
      add(k.model.geo, next())
    }
    for (const w of A.guns) add(w.geo, next())
    for (const q of [this.flesh.chunk, rocketGeo(), discGeo(), nadeGeo(), gemGeo()]) add(q, next())
    for (const k of [K.field, K.hole]) g.add(this.special(k))
    const all: T.Object3D[] = []
    this.scene.traverse(o => {
      if (o.frustumCulled) all.push(o)
    })
    all.forEach(o => (o.frustumCulled = false))
    for (const m of this.partMat) add(this.parts[0].geometry, m)
    this.scene.add(g)
    this.render(0.016)
    this.scene.remove(g)
    all.forEach(o => (o.frustumCulled = true))
    this.pool.push(...mats)
  }
  setScale(k: number) {
    this.scale = k
    this.targets(false)
  }
  /** Het personage zelf, of zolang dat er nog niet is een ander dat er wel staat */
  kit(id: string): PilotKit {
    return this.kits.get(id) ?? this.kits.values().next().value!
  }
  /** Haalt personages op en zet ze klaar op de videokaart, zodat er in het spel niets hapert */
  need(ids: Iterable<string>): Promise<void> {
    const all: Promise<void>[] = []
    for (const id of new Set(ids)) {
      if (this.kits.has(id)) continue
      let p = this.loading.get(id)
      if (!p) {
        p = this.A.skin(id)
          .then(m => this.addKit(id, m))
          .finally(() => setTimeout(() => this.loading.delete(id), this.kits.has(id) ? 0 : 5000))
        this.loading.set(id, p)
      }
      all.push(p)
    }
    return Promise.all(all).then(() => {})
  }
  private addKit(id: string, m: Model) {
    const k = makeKit(m)
    // ruime bol om elke houding en val, zodat wie buiten beeld staat niet wordt getekend
    m.geo.boundingSphere = new T.Sphere(new V(0, 1, 0), 2.1)
    this.kits.set(id, k)
    this.r.initTexture(m.a)
    this.r.initTexture(m.b)
    // één keer tekenen in een klein beeld zet ook alle losse delen op de videokaart
    const s = new T.Scene(),
      mat = this.loose(m.a, m.b),
      t = (this.tiny ??= new T.WebGLRenderTarget(4, 4)),
      old = this.r.getRenderTarget()
    for (const geo of [...k.pieces.map(p => p.geo), ...Object.values(k.limbs).map(p => p.geo), k.arms, m.geo]) {
      const o = new T.Mesh(geo, mat)
      o.frustumCulled = false
      s.add(o)
    }
    this.r.setRenderTarget(t)
    this.r.render(s, this.cam)
    this.r.setRenderTarget(old)
    this.pool.push(mat)
    if (this.fp?.skin === id) this.setSelf(id, this.fp.team)
  }
  private tiny?: T.WebGLRenderTarget
  private paint(m: Mat, team: number) {
    const c = team < 0 ? [0, 0, 0] : TEAM[team]
    ;(m.uniforms.uTeam.value as T.Vector4).set(c[0], c[1], c[2], team < 0 ? 1 : 2)
  }
  actor(id: number, team: number, skin: string): Actor {
    let a = this.actors.get(id)
    if (a && a.skin === skin && a.kit === this.kit(skin)) {
      if (a.team !== team) this.paint(a.mat, (a.team = team))
      return a
    }
    // wie dood op de grond ligt, blijft liggen tot hij terugkomt
    if (a && a.skin === skin && a.dead > 0) return a
    if (!this.kits.has(skin)) this.need([skin]).catch(() => {})
    if (a) this.drop(id)
    const k = this.kit(skin),
      mat = this.modelMat(k.model.a, k.model.b, true),
      gm = this.modelMat(this.A.guns[0].a, this.A.guns[0].b),
      poser = new Poser(k.model.rig!)
    mat.uniforms.uB.value = poser.M
    this.paint(mat, team)
    gm.uniforms.uAmb.value = mat.uniforms.uAmb.value
    mat.uniforms.uLift.value = gm.uniforms.uLift.value = 0.17
    const mesh = new T.Mesh(k.model.geo, mat),
      gun = new T.Mesh(this.A.guns[0].geo, gm)
    mesh.matrixAutoUpdate = gun.matrixAutoUpdate = false
    this.scene.add(mesh, gun)
    a = {
      id,
      team,
      skin,
      kit: k,
      poser,
      mesh,
      gun,
      gunI: 0,
      mat,
      gmat: gm,
      stumps: [],
      dead: 0,
      fall: [0, 0, 0],
      cut: [],
      hidden: false,
      recoil: 0,
      land: 0,
      blood: 0,
      root: new T.Matrix4(),
      vel: [0, 0, 0],
      lastG: 0,
      flash: 0,
      seen: true,
      burn: null
    }
    this.actors.set(id, a)
    return a
  }
  drop(id: number) {
    const a = this.actors.get(id)
    if (!a) return
    this.scene.remove(a.mesh, a.gun)
    this.unStump(a)
    a.mat.dispose()
    a.gmat.dispose()
    this.actors.delete(id)
  }
  unStump(a: Actor) {
    for (const x of a.stumps) {
      this.scene.remove(x)
      this.pool.push(x.material as Mat)
    }
    a.stumps = []
  }
  /** Eigen armen in beeld: personage en team */
  setSelf(skin: string, team: number) {
    const f = this.fp,
      k = this.kits.get(skin === 'breaker' ? skin : HANDS) ?? this.kit(HANDS)
    f.skin = skin
    f.team = team
    if (!this.kits.has(skin)) this.need([skin]).catch(() => {})
    f.arms.geometry = k.arms
    f.mat.uniforms.tA.value = k.model.a
    f.mat.uniforms.tB.value = k.model.b
    this.paint(f.mat, team)
    if (team < 0 && k !== this.kits.get(skin)) {
      const c = new T.Color(skinOf(skin).c).multiplyScalar(0.5)
      ;(f.mat.uniforms.uTeam.value as T.Vector4).set(c.r, c.g, c.b, 2)
    }
    f.poser = new Poser(k.model.rig!)
    f.mat.uniforms.uB.value = f.poser.M
  }
  // ---------- per beeld
  update(dt: number, list: FrameActor[], me: number, eye: V3, yaw: number, pitch: number, roll: number, itemUp: boolean[], fov: number) {
    this.time += dt
    this.uni.uT.value = this.time % 1000
    const cr = this.level.crane
    if (cr) {
      const b = cr.box,
        up = cr.axis === 'y'
      this.crane.position.set(up ? 0 : this.col.craneX, up ? this.col.craneX : 0, 0)
      this.ambient((b[0] + b[3]) / 2 + this.crane.position.x, b[4] + this.crane.position.y, (b[2] + b[5]) / 2, this.craneAmb)
    }
    const c = this.cam
    this.shake = Math.max(0, this.shake - dt * 2.6)
    const sh = this.shake * this.shake * 0.05
    c.fov = fov
    c.position.set(eye[0], eye[1], eye[2])
    c.rotation.set(pitch + (Math.random() - 0.5) * sh, yaw + (Math.random() - 0.5) * sh, roll + (Math.random() - 0.5) * sh, 'YXZ')
    c.updateMatrixWorld()
    const seen = new Set<number>(),
      near: { d: number; p: V3 }[] = []
    for (const f of list) {
      seen.add(f.id)
      const a = this.actor(f.id, f.team, f.skin)
      this.animate(a, f, dt, f.id === me)
      if (f.alive) near.push({ d: Math.hypot(f.pos[0] - eye[0], f.pos[1] - eye[1], f.pos[2] - eye[2]), p: f.pos })
    }
    for (const id of [...this.actors.keys()]) if (!seen.has(id)) this.drop(id)
    near.sort((a, b) => a.d - b.d)
    const nc = this.q ? 6 : 3
    for (let i = 0; i < 6; i++) {
      const n = i < nc ? near[i] : undefined
      if (n) this.caps[i].set(n.p[0], n.p[1] + 0.15, n.p[2], 1)
      else this.caps[i].w = 0
    }
    this.items.forEach((g, i) => {
      g.visible = itemUp[i]
      this.hazeK[i] += ((itemUp[i] ? 1 : 0) - this.hazeK[i]) * Math.min(1, dt * (itemUp[i] ? 1.6 : 5))
      g.rotation.y = this.time * 1.4 + i
      const b = g.position.y
      g.children.forEach(o => {
        if (!o.userData.y0) o.userData.y0 = o.position.y + 1e-6
        o.position.y = o.userData.y0 + Math.sin(this.time * 2.2 + i) * 0.05
      })
      void b
    })
    this.stepGibs(dt)
    this.stepProjs(dt)
    for (const [id, p] of this.hooks) {
      const m = list.some(f => f.id === id && f.alive) ? this.muzzle(id, id === me) : null
      if (!m) continue
      this.fx.beam(m, p, Math.max(dt * 1.6, 0.02), [0.55, 0.4, 0.95], 0.016)
      if (Math.random() < dt * 20) this.fx.sparks(p, [0, 0.3, 0], [0.6, 0.35, 1], 2, 3)
    }
    this.stepJets(dt, eye)
    if (this.look.sky === 'dok' && Math.random() < dt * 5) {
      const x = 10 + Math.random() * 18,
        z = -10 + Math.random() * 20
      this.fx.part([x, 3 + Math.random() * 9, z], [-0.2, -0.05, 0.1], 7, [1, 0.8, 0.6], 0.35, 0.012, 0.012, 0, 0)
    }
    // gloeiende vonken die door de hal drijven
    if (Math.random() < dt * [5, 9, 16][this.q] * this.look.embers) {
      const a = Math.random() * 6.283,
        r = 2 + Math.random() * 11
      this.fx.part(
        [eye[0] + Math.cos(a) * r, Math.max(0.3, eye[1] - 1.5 + Math.random() * 5), eye[2] + Math.sin(a) * r],
        [0.7 + Math.random() * 0.9, 0.25 - Math.random() * 0.9, (Math.random() - 0.5) * 1.6],
        1.6 + Math.random() * 1.8,
        this.look.ember,
        3.2,
        0.011,
        0.008,
        0.1,
        2
      )
    }
    // vonken uit gescheurde kabels, met een korte flits als je dichtbij bent
    if (this.M.lamps.sparks.length && Math.random() < dt * 0.9) {
      const p = this.M.lamps.sparks[(Math.random() * this.M.lamps.sparks.length) | 0] as V3
      this.fx.sparks(p, [0, -0.3, 0], [1, 0.6, 0.25], 18, 4)
      if (Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]) < 14) this.fx.light([p[0], p[1] - 0.2, p[2]], [1.1, 0.75, 0.4], 4.5, 0.18)
    }
    this.hurt = Math.max(0, this.hurt - dt * 1.9)
    for (let i = 0; i < 3; i++) this.flash[i] *= Math.exp(-dt * 7)
  }
  animate(a: Actor, f: FrameActor, dt: number, self: boolean) {
    const s = Math.sin(f.yaw),
      k = Math.cos(f.yaw)
    a.recoil = Math.max(0, a.recoil - dt * 6)
    a.land = Math.max(0, a.land - dt * 5)
    a.flash = Math.max(0, a.flash - dt * 6)
    a.vel = f.vel
    if (f.alive) {
      if (a.dead > 0 || a.hidden) {
        a.dead = 0
        a.cut = []
        a.hidden = false
        this.unStump(a)
      }
      const pi: PoseIn = {
        fwd: -f.vel[0] * s - f.vel[2] * k,
        right: f.vel[0] * k - f.vel[2] * s,
        vy: f.vel[1],
        ground: f.ground,
        pitch: f.pitch,
        wep: f.wep,
        dt,
        recoil: a.recoil,
        land: a.land
      }
      a.poser.pose(pi)
      a.root.makeRotationY(f.yaw + Math.PI).setPosition(f.pos[0], f.pos[1], f.pos[2])
      a.blood = this.gore === 'uit' ? 0 : Math.max(0, 1 - f.health / 100)
      if (a.gunI !== f.wep) {
        a.gunI = f.wep
        a.gun.geometry = this.A.guns[f.wep].geo
        a.gmat.uniforms.tA.value = this.A.guns[f.wep].a
        a.gmat.uniforms.tB.value = this.A.guns[f.wep].b
      }
      a.gun.matrix.multiplyMatrices(a.root, a.poser.gun)
      a.gun.matrixWorldNeedsUpdate = true
      a.mat.uniforms.uFade.value = f.protect > 0 ? 0.35 + Math.sin(this.time * 30) * 0.2 : 0
      const g = a.flash
      ;(a.mat.uniforms.uGlow.value as T.Vector3).set(g * 0.34, g * 0.05, g * 0.025)
    } else if (a.dead > 0) this.corpse(a, dt)
    const vis = !self && !a.hidden && (f.alive || a.dead > 0)
    a.mesh.visible = vis
    a.gun.visible = vis && f.alive
    a.mesh.matrix.copy(a.root)
    a.mesh.matrixWorldNeedsUpdate = true
    if (vis) {
      this.ambient(a.root.elements[12], a.root.elements[13] + 1.1, a.root.elements[14], a.mat.uniforms.uAmb.value)
      a.mat.uniforms.uBlood.value = a.blood
    }
  }
  /** Lichaam zakt in elkaar en glijdt door; de afgeschoten delen zijn weggelaten */
  corpse(a: Actor, dt: number) {
    a.dead += dt
    const P = a.poser,
      t = a.dead,
      k = Math.min(1, t / 0.55),
      e = k * k * (3 - 2 * k),
      v = a.fall
    const p = new V(a.root.elements[12], a.root.elements[13], a.root.elements[14])
    v[1] -= 22 * dt
    const fr = this.col.ray([p.x, p.y + 0.9, p.z], [0, -0.9 + Math.min(0, v[1] * dt), 0])
    if (fr.t < 1) {
      p.y = p.y + 0.9 + (-0.9 + Math.min(0, v[1] * dt)) * fr.t
      if (v[1] < 0) v[1] = 0
      const q = Math.exp(-dt * 5)
      v[0] *= q
      v[2] *= q
    } else p.y += v[1] * dt
    const w = this.col.ray([p.x, p.y + 0.5, p.z], [v[0] * dt * 3, 0, v[2] * dt * 3])
    if (w.t >= 1) {
      p.x += v[0] * dt
      p.z += v[2] * dt
    } else {
      v[0] = v[2] = 0
    }
    if (t < dt * 1.5 || !a.mesh.userData.rot) a.mesh.userData.rot = Math.atan2(v[0], v[2])
    const yaw = a.mesh.userData.yaw as number,
      rel = (a.mesh.userData.rot as number) - yaw,
      R = P.R,
      P0 = P.P,
      q = (x: number, y: number, z: number, an: number) => new T.Quaternion().setFromAxisAngle(new V(x, y, z).normalize(), an)
    // vallen in de richting van de klap; ledematen klappen los mee
    const ax = new V(Math.cos(rel), 0, -Math.sin(rel)),
      H = P.H
    R[0].copy(q(ax.x, 0, ax.z, e * 1.5))
    P0[0].set(0, H[0].y * (1 - e) + 0.17 * e, 0)
    P.set(1, 0, q(ax.x, 0, ax.z, 0.12 * (1 - e)).multiply(R[0]))
    P.set(2, 1, q(ax.x, 0.3, ax.z, e * 0.12).multiply(R[0]))
    P.set(3, 2, q(ax.z, 0, ax.x, 0.5 * e).multiply(R[2]))
    const wob = Math.exp(-t * 3) * Math.sin(t * 16) * 0.35
    for (const [b, s] of [
      [4, 1],
      [11, -1]
    ]) {
      P.set(b, 2, R[2])
      P.set(b + 1, b, q(0, 0, 1, s * (0.5 + 0.55 * e) + wob).premultiply(R[2]))
      P.set(b + 2, b + 1, q(1, 0, 0, -0.8 * e * (s > 0 ? 1 : 0.4)).premultiply(R[b + 1]))
      P.set(b + 3, b + 2, R[b + 2])
      P.set(b + 4, 0, q(1, 0, 0, (s > 0 ? -0.75 : -0.12) * e + wob * 0.5).premultiply(R[0]))
      R[b + 4].multiply(q(0, 0, 1, s * 0.22 * e))
      P.set(b + 5, b + 4, q(1, 0, 0, (s > 0 ? 1.3 : 0.35) * e + 0.4 * (1 - e)).premultiply(R[b + 4]))
      P.set(b + 6, b + 5, q(1, 0, 0, 0.5 * e).premultiply(R[b + 5]))
    }
    P.done()
    for (const c of a.cut) this.collapse(P, c)
    a.root.makeRotationY(yaw).setPosition(p.x, p.y, p.z)
    for (const s of a.stumps) {
      const [bone, off, dir] = s.userData.at as [number, T.Vector3, T.Vector3]
      const m = new T.Matrix4().multiplyMatrices(a.root, P.M[bone])
      s.position.copy(off).applyMatrix4(m)
      s.quaternion.setFromUnitVectors(new V(0, 1, 0), dir.clone().transformDirection(m))
      this.ambient(s.position.x, s.position.y + 0.4, s.position.z, (s.material as Mat).uniforms.uAmb.value)
      if (a.burn) {
        const k = Math.exp(-t * 1.1) * 2
        ;(s.material as Mat).uniforms.uGlow.value.set(a.burn[0] * k, a.burn[1] * k, a.burn[2] * k)
        if (Math.random() < dt * 14 * k)
          this.fx.part([s.position.x, s.position.y, s.position.z], [0, 0.8, 0], 0.7, [0.06, 0.05, 0.055], 0.5, 0.04, 0.2, -0.5, 1)
      } else if (t < 1.6 && Math.random() < dt * 26)
        this.fx.part(
          [s.position.x, s.position.y, s.position.z],
          [Math.random() - 0.5, 1.6 * Math.exp(-t) + Math.random(), Math.random() - 0.5],
          0.5,
          [0.14, 0.005, 0.004],
          0.95,
          0.035,
          0.02,
          13,
          4
        )
    }
    if (t > 1 && t - dt <= 1 && this.gore !== 'uit')
      this.fx.decal([p.x, p.y + 0.01, p.z], [0, 1, 0], this.fit([p.x, p.y + 0.01, p.z], [0, 1, 0], 1.1), 0, 14)
    const f = Math.max(0, (t - 5.2) / 0.8)
    a.mat.uniforms.uFade.value = f
    for (const s of a.stumps) (s.material as Mat).uniforms.uFade.value = f
    if (t > 6) {
      a.hidden = true
      a.dead = 0
      this.unStump(a)
    }
  }
  collapse(P: Poser, part: Part) {
    const b = limbBones(part),
      h = P.H[b[0]].clone().applyMatrix4(P.M[part === 'head' ? 2 : part.startsWith('arm') ? b[0] - 1 : 0])
    for (const i of b) P.M[i].makeScale(0, 0, 0).setPosition(h)
  }
  kill(id: number, gib: boolean, parts: Part[], dir: V3, w: number, weapon: number) {
    const a = this.actors.get(id)
    if (!a || w < 0) {
      if (a) {
        a.hidden = true
        a.dead = 0
      }
      return
    }
    const o = a.root.elements,
      pos: V3 = [o[12], o[13], o[14]],
      g = this.gore,
      me = !a.mesh.visible
    this.throwGun(a, dir)
    if (g === 'uit') {
      this.shards(pos, a.team, a.skin)
      a.hidden = true
      a.dead = 0
      return
    }
    const c: V3 = [pos[0], pos[1] + 1.1, pos[2]]
    if (w !== W.tether) {
      this.fx.bleed(c, dir, gib ? 7 : 3)
      this.stain(c, dir, gib ? 7 : 3)
    }
    void me
    void weapon
    if (g === 'beperkt') {
      gib = false
      parts = []
    }
    a.burn = w === W.cascade ? [2.6, 0.35, 0.9] : null
    if (gib && w === W.tether) {
      this.char(a, c, dir)
      return
    }
    if (gib) {
      const kit = a.kit
      PIECES.forEach((_, i) =>
        this.addGib(
          a,
          kit.pieces[i],
          PIECES[i].b[0],
          c,
          dir,
          w === W.singularity ? 14 : w === 2 || w === W.payload || w === W.geode ? 9 : 6
        )
      )
      for (let i = 0; i < (this.q > 1 ? 9 : 4); i++) this.meat(c, dir, 8)
      this.fx.light(c, [2, 0.3, 0.2], 5, 0.2)
      a.hidden = true
      a.dead = 0
      return
    }
    a.dead = 1e-3
    a.hidden = false
    const yaw = Math.atan2(o[8], o[0])
    a.mesh.userData.yaw = yaw
    a.mesh.userData.rot = 0
    const blast = w === 2 || w === W.payload || w === W.geode,
      kv = blast ? 7 : w === 1 ? 5 : 3
    a.fall = [a.vel[0] * 0.5 + dir[0] * kv, Math.max(a.vel[1] * 0.4, 0) + (blast ? 5 : 1.6), a.vel[2] * 0.5 + dir[2] * kv]
    if (Math.hypot(a.fall[0], a.fall[2]) < 0.3) a.fall[0] = 0.3
    a.cut = parts
    for (const p of parts) {
      if (p === 'torso') continue
      const b = limbBones(p)[0]
      this.addGib(a, a.kit.limbs[p], b, c, dir, w === 0 || w === W.cascade ? 3 : 6, a.burn)
      const bone = p === 'head' ? 2 : p.startsWith('arm') ? b - 1 : 0,
        H = a.poser.H,
        off = H[b].clone(),
        d = p === 'head' ? new V(0, 1, 0) : p.startsWith('arm') ? new V(p === 'armL' ? 1 : -1, -0.25, 0) : new V(0, -1, 0)
      if (p === 'head') off.y += 0.05
      const m = this.fleshMat(),
        s = new T.Mesh(this.flesh.stump, m)
      s.scale.setScalar(p === 'head' ? 0.085 : p.startsWith('arm') ? 0.1 : 0.125)
      s.userData.at = [bone, off, d.normalize()]
      this.scene.add(s)
      a.stumps.push(s)
    }
  }
  /** Tether: het lichaam verkoolt en valt in stukken uiteen, zonder bloed */
  char(a: Actor, c: V3, dir: V3) {
    const n0 = this.gibs.length
    PIECES.forEach((_, i) => this.addGib(a, a.kit.pieces[i], PIECES[i].b[0], c, [dir[0] * 0.3, 0, dir[2] * 0.3], 2.2, [0.42, 0.11, 0.8]))
    for (const g of this.gibs.slice(Math.min(n0, this.gibs.length - 1)))
      for (const m of [g.mat, g.m.userData.flesh as Mat | undefined])
        if (m && g.t === 0) {
          m.uniforms.uTint.value.set(0.09, 0.085, 0.09, 1)
          m.uniforms.uBlood.value = 0
          g.trail = 0
        }
    this.fx.light(c, [3, 1.4, 6], 6, 0.4)
    this.fx.many(26, () => {
      const v = this.fx.rnd(1.2),
        smoke = Math.random() < 0.45
      this.fx.part(
        [c[0] + v[0] * 0.3, c[1] + v[1] * 0.7, c[2] + v[2] * 0.3],
        [v[0], 0.6 + Math.random(), v[2]],
        0.9 + Math.random() * 0.9,
        smoke ? [0.05, 0.045, 0.05] : [0.7, 0.3, 1],
        smoke ? 0.6 : 2,
        smoke ? 0.08 : 0.03,
        smoke ? 0.55 : 0.006,
        -0.6,
        smoke ? 1 : 0
      )
    })
    a.hidden = true
    a.dead = 0
  }
  fleshMat() {
    return this.loose(this.flesh.a, this.flesh.b, 0.028, 0)
  }
  addGib(
    a: Actor,
    s: { geo: T.BufferGeometry; center: T.Vector3; size: T.Vector3 },
    bone: number,
    c: V3,
    dir: V3,
    force: number,
    glow: V3 | null = null
  ) {
    const k = a.kit.model,
      mat = this.loose(k.a, k.b, 0.08),
      m = new T.Mesh(s.geo, mat)
    mat.uniforms.uBlood.value = 0.75
    this.paint(mat, a.team)
    m.matrixAutoUpdate = false
    const M = new T.Matrix4().multiplyMatrices(a.root, a.poser.M[bone]),
      p = s.center.clone().applyMatrix4(M),
      q = new T.Quaternion().setFromRotationMatrix(M)
    if (!Number.isFinite(q.x) || M.determinant() < 0.01) {
      this.pool.push(mat)
      return
    }
    // vlees en bot op het breukvlak
    const H = a.poser.H,
      up = bone === 0 || bone === 3 ? -1 : 0,
      fm = this.fleshMat(),
      st = new T.Mesh(this.flesh.stump, fm)
    fm.uniforms.uAmb.value = mat.uniforms.uAmb.value
    m.userData.flesh = fm
    const jb = bone === 1 ? 1 : bone
    st.position.copy(H[jb])
    const od = bone === 3 ? new V(0, -1, 0) : bone === 0 ? new V(0, 1, 0) : bone === 1 ? new V(0, -1, 0) : new V(0, 1, 0)
    if (bone === 0) st.position.y += 0.1
    if (bone === 3) st.position.y += 0.03
    void up
    st.quaternion.setFromUnitVectors(new V(0, 1, 0), od)
    st.scale.setScalar(
      bone < 3
        ? 0.15
        : bone === 3
          ? 0.075
          : [6, 13].includes(bone)
            ? 0.062
            : [9, 16].includes(bone)
              ? 0.078
              : [8, 15].includes(bone)
                ? 0.11
                : 0.08
    )
    m.add(st)
    const v = p
      .clone()
      .sub(new V(c[0], c[1] - 0.3, c[2]))
      .normalize()
      .multiplyScalar(force * (0.35 + Math.random() * 0.6))
    v.x += dir[0] * force * 0.6 + a.vel[0] * 0.4
    v.y += 3 + Math.random() * force * 0.55
    v.z += dir[2] * force * 0.6 + a.vel[2] * 0.4
    this.push({
      m,
      v,
      w: new V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(22),
      q,
      p,
      c: s.center,
      r: Math.max(0.07, Math.min(s.size.x, s.size.y, s.size.z) * 0.42),
      t: 0,
      rest: 0,
      trail: 1,
      mat,
      life: 9,
      ...(glow ? { glow } : {})
    })
  }
  meat(c: V3, dir: V3, force: number) {
    const mat = this.fleshMat(),
      m = new T.Mesh(this.flesh.chunk, mat)
    m.matrixAutoUpdate = false
    const s = 0.035 + Math.random() * 0.055
    m.userData.s = s
    this.push({
      m,
      v: new V((Math.random() - 0.5) * force + dir[0] * 3, 2 + Math.random() * force * 0.8, (Math.random() - 0.5) * force + dir[2] * 3),
      w: new V(Math.random(), Math.random(), Math.random()).multiplyScalar(18),
      q: new T.Quaternion(),
      p: new V(c[0], c[1], c[2]),
      c: new V(),
      r: s * 0.8,
      t: 0,
      rest: 0,
      trail: 0.6,
      mat,
      life: 7
    })
  }
  throwGun(a: Actor, dir: V3) {
    const g = this.A.guns[a.gunI],
      mat = this.loose(g.a, g.b),
      m = new T.Mesh(g.geo, mat)
    m.matrixAutoUpdate = false
    const M = a.gun.matrix,
      p = new V().setFromMatrixPosition(M)
    if (p.lengthSq() < 1e-6) {
      this.pool.push(mat)
      return
    }
    this.push({
      m,
      v: new V(a.vel[0] * 0.5 + dir[0] * 3, 4, a.vel[2] * 0.5 + dir[2] * 3),
      w: new V(3, 6, 2),
      q: new T.Quaternion().setFromRotationMatrix(M),
      p,
      c: new V(),
      r: 0.07,
      t: 0,
      rest: 0,
      trail: 0,
      mat,
      life: 5
    })
  }
  push(g: Gib) {
    this.scene.add(g.m)
    this.gibs.push(g)
    while (this.gibs.length > this.maxGibs) this.unGib(this.gibs[0])
  }
  unGib(g: Gib) {
    this.scene.remove(g.m)
    this.pool.push(g.mat)
    if (g.m.userData.flesh) this.pool.push(g.m.userData.flesh as Mat)
    this.gibs.splice(this.gibs.indexOf(g), 1)
  }
  stepGibs(dt: number) {
    for (const g of [...this.gibs]) {
      g.t += dt
      if (g.t > g.life) {
        this.unGib(g)
        continue
      }
      if (g.t > g.life - 0.8) {
        const f = (g.t - g.life + 0.8) / 0.8,
          fm = g.m.userData.flesh as Mat | undefined
        g.mat.uniforms.uFade.value = f
        if (fm) fm.uniforms.uFade.value = f
      }
      if (g.glow) {
        // de wond gloeit na en dooft in een paar tellen
        const k = Math.exp(-g.t * 1.3) * (0.8 + 0.2 * Math.sin(g.t * 31)),
          fm = g.m.userData.flesh as Mat | undefined
        fm?.uniforms.uGlow.value.set(g.glow[0] * k * 2, g.glow[1] * k * 2, g.glow[2] * k * 2)
        g.mat.uniforms.uGlow.value.set(g.glow[0] * k * 0.06, g.glow[1] * k * 0.06, g.glow[2] * k * 0.06)
      }
      if (g.rest < 0.25) {
        g.v.y -= 20 * dt
        const d: V3 = [g.v.x * dt, g.v.y * dt, g.v.z * dt],
          h = this.col.sweep([g.p.x, g.p.y, g.p.z], d, [g.r, g.r, g.r], { t: 1, n: [0, 0, 0], brush: null, inside: false })
        if (h.inside) {
          g.v.set(0, 0, 0)
          g.rest = 1
        }
        g.p.x += d[0] * h.t
        g.p.y += d[1] * h.t
        g.p.z += d[2] * h.t
        if (h.brush && !h.inside) {
          const n = new V(h.n[0], h.n[1], h.n[2]),
            vn = g.v.dot(n),
            hard = -vn
          g.v.addScaledVector(n, -vn * 1.32).multiplyScalar(0.66)
          g.w.multiplyScalar(0.55)
          if (hard > 3 && g.trail && this.gore !== 'uit') {
            const at: V3 = [g.p.x - n.x * g.r, g.p.y - n.y * g.r, g.p.z - n.z * g.r]
            this.fx.decal(at, h.n, this.fit(at, h.n, 0.22 + Math.random() * 0.4), 0, 13)
            this.onSplat?.([g.p.x, g.p.y, g.p.z], Math.min(1, hard / 12))
          }
          if (g.v.length() < 0.9 && n.y > 0.6) g.rest += dt * 4
        }
        const wl = g.w.length()
        if (wl > 0.05) g.q.premultiply(new T.Quaternion().setFromAxisAngle(g.w.clone().normalize(), wl * dt))
        if (g.trail && g.t < 1.4 && Math.random() < dt * 42 * g.trail)
          this.fx.part([g.p.x, g.p.y, g.p.z], [g.v.x * 0.3, g.v.y * 0.3, g.v.z * 0.3], 0.4, [0.13, 0.005, 0.004], 0.9, 0.04, 0.06, 9, 4)
      }
      const s = (g.m.userData.s as number) ?? 1,
        o = g.c.clone().multiplyScalar(s).applyQuaternion(g.q)
      g.m.matrix.compose(new V(g.p.x - o.x, g.p.y - o.y, g.p.z - o.z), g.q, new V(s, s, s))
      g.m.matrixWorldNeedsUpdate = true
      if (g.rest < 0.25 || g.t < 0.5) this.ambient(g.p.x, g.p.y + 0.3, g.p.z, g.mat.uniforms.uAmb.value)
      if (g.p.y < -14) this.unGib(g)
    }
  }
  onSplat?: (p: V3, k: number) => void
  stain(p: V3, d: V3, n: number) {
    for (let i = 0; i < n; i++) {
      const r: V3 = [d[0] + (Math.random() - 0.5) * 1.6, d[1] - Math.random() * 1.3, d[2] + (Math.random() - 0.5) * 1.6],
        l = 3.6 / Math.hypot(...r),
        h = this.col.ray(p, [r[0] * l, r[1] * l, r[2] * l])
      if (h.t >= 1 || h.inside) continue
      const at: V3 = [p[0] + r[0] * l * h.t, p[1] + r[1] * l * h.t, p[2] + r[2] * l * h.t],
        nn: V3 = [h.n[0], h.n[1], h.n[2]]
      this.fx.decal(at, nn, this.fit(at, nn, 0.35 + Math.random() * 0.75), 0, 14)
    }
  }
  /** Verkleint een vlek tot die helemaal op het vlak past en niet over een rand steekt */
  fit(p: V3, n: V3, size: number) {
    const u: V3 = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [n[2], 0, -n[0]],
      b: V3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]]
    for (let k = 0; k < 4; k++) {
      let ok = true
      for (const [x, y] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ]) {
        const q: V3 = [0, 1, 2].map(i => p[i] + (u[i] * x + b[i] * y) * size * 0.75 + n[i] * 0.1) as V3
        if (this.col.ray(q, [-n[0] * 0.2, -n[1] * 0.2, -n[2] * 0.2]).t >= 1) {
          ok = false
          break
        }
      }
      if (ok) break
      size *= 0.6
    }
    return size
  }
  shards(p: V3, team: number, skin: string) {
    const q = new T.Color(skinOf(skin).c),
      c: V3 = team < 0 ? [q.r, q.g, q.b] : team ? [0.35, 0.7, 1] : [1, 0.3, 0.15]
    this.fx.many(60, () => {
      const v = this.fx.rnd(5)
      this.fx.part(
        [p[0] + v[0] * 0.07, p[1] + Math.random() * 1.7, p[2] + v[2] * 0.07],
        [v[0], v[1] + 2, v[2]],
        0.5 + Math.random() * 0.7,
        c,
        4,
        0.02,
        0.005,
        3,
        2
      )
    })
    this.fx.light([p[0], p[1] + 1, p[2]], [c[0] * 5, c[1] * 5, c[2] * 5], 7, 0.35)
  }
  /** Vonken of spatten in de kleur van het gevaar waar iemand in staat */
  scald(at: V3, z: Harm) {
    const c: V3 =
      z === 'slijm' || z === 'straling'
        ? [0.3, 1, 0.35]
        : z === 'stroom'
          ? [0.55, 0.8, 1]
          : z === 'lift' || z === 'ventilator'
            ? [1, 0.8, 0.5]
            : [1, 0.5, 0.15]
    this.fx.sparks(at, [0, 1, 0], c, 12, 5)
    this.fx.light(at, [c[0] * 2, c[1] * 2, c[2] * 2], 5, 0.15)
  }
  hit(id: number, at: V3, dir: V3, dmg: number) {
    const a = this.actors.get(id)
    if (a) a.flash = Math.min(1, dmg / 40 + 0.25)
    if (this.gore === 'uit') this.fx.sparks(at, [-dir[0], 0.3, -dir[2]], [0.7, 0.9, 1], 8)
    else {
      this.fx.bleed(at, dir, Math.min(2.2, 0.35 + dmg / 45))
      if (dmg > 20) this.stain(at, dir, 1)
    }
  }
  // ---------- projectielen
  private spare: T.Object3D[][] = [[], []]
  /** Plasmaveld of zwart gat; hergebruikt, zodat er in een gevecht niets nieuws gemaakt wordt */
  special(kind: number): T.Object3D {
    const old = this.spare[kind === K.hole ? 1 : 0].pop()
    if (old) return old
    const u = { tN: { value: this.A.noise }, uT: this.uni.uT, uExp: this.uni.uExp, uK: { value: 1 } } as Record<string, T.IUniform>,
      mk = (vs: string, fs: string, o: Partial<T.ShaderMaterialParameters>) =>
        new T.ShaderMaterial({ glslVersion: T.GLSL3, uniforms: u, vertexShader: vs, fragmentShader: fs, ...o }),
      glow: Partial<T.ShaderMaterialParameters> = {
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        blending: T.CustomBlending,
        blendSrc: T.OneFactor,
        blendDst: T.OneMinusSrcAlphaFactor
      },
      g = new T.Group()
    if (kind === K.field) {
      const m = new T.Mesh(new T.CircleGeometry(1, 32).rotateX(-Math.PI / 2), mk(S.FIELD_VS, S.FIELD_FS, glow))
      m.renderOrder = 2
      g.add(m)
    } else {
      const disc = new T.Mesh(
        new T.RingGeometry(0.42, 1, 40, 1).rotateX(-Math.PI / 2),
        mk(S.HOLE_VS, S.HOLE_FS, { ...glow, defines: { DISC: '' } })
      )
      disc.scale.setScalar(2.3)
      disc.renderOrder = 2
      g.add(new T.Mesh(this.glowGeo, mk(S.HOLE_VS, S.HOLE_FS, {})), disc)
    }
    g.traverse(o => (o.frustumCulled = false))
    g.userData.u = u
    g.userData.kind = kind
    return g
  }
  private gemM?: Mat
  addProj(id: number, kind: number, p: V3, v: V3) {
    let o: T.Object3D
    if (kind === 2 || kind === 3) {
      const g = new T.Group(),
        body = new T.Mesh(rocketGeo(), this.steel())
      g.add(body)
      o = g
    } else if (kind === 1) {
      o = new T.Mesh(discGeo(), this.steel())
    } else if (kind >= K.grenade && kind <= K.shrapnel) {
      o = new T.Mesh(nadeGeo(), this.steel())
      o.scale.setScalar(kind === K.shrapnel ? 0.7 : 1.15)
    } else if (kind === K.crystal) {
      o = new T.Mesh(gemGeo(), (this.gemM ??= this.kitMat([0.03, 0.62, 0.14])))
    } else if (kind === K.field || kind === K.hole) {
      o = this.special(kind)
      o.children[0].visible = kind === K.hole
      o.scale.setScalar(kind === K.hole ? 0.16 : 1)
    } else o = new T.Object3D()
    o.position.set(...p)
    this.scene.add(o)
    this.projs.set(id, { o, kind, p: [...p], v: [...v], t: 0, hover: false, next: 0 })
  }
  setProj(id: number, p: V3, v: V3, n?: V3) {
    const q = this.projs.get(id)
    if (q) {
      const still = !v[0] && !v[1] && !v[2]
      if (still && !q.hover) q.t = 0
      if (n) q.o.quaternion.setFromUnitVectors(new V(0, 1, 0), new V(n[0], n[1], n[2]))
      q.p = [...p]
      q.v = [...v]
      q.hover = !v[0] && !v[1] && !v[2]
    }
  }
  /** Haalt een projectiel weg en geeft de soort terug */
  endProj(id: number) {
    const q = this.projs.get(id)
    if (!q) return -1
    this.scene.remove(q.o)
    this.projs.delete(id)
    if (q.o.userData.u) this.spare[q.kind === K.hole ? 1 : 0].push(q.o)
    return q.kind
  }
  /** Monding van het wapen van een speler, in de wereld */
  muzzle(id: number, me: boolean): V3 | null {
    const ac = this.actors.get(id)
    if (me) {
      const x = this.A.guns[this.fp.wep].geo.boundingBox!.max.x,
        q = new V(x, 0.02, 0).applyMatrix4(this.fp.gun.matrix).applyMatrix4(this.cam.matrixWorld)
      q.sub(this.cam.position).multiplyScalar(0.75).add(this.cam.position)
      return [q.x, q.y, q.z]
    }
    if (!ac?.mesh.visible) return null
    const q = new V(this.A.guns[ac.gunI].geo.boundingBox!.max.x, 0.02, 0).applyMatrix4(ac.gun.matrix)
    return [q.x, q.y, q.z]
  }
  /** Bliksem: een rechte kern met grillige zijtakken */
  arc(a: V3, b: V3, c: V3, life: number, wd: number) {
    this.fx.beam(a, b, life, c, wd)
    const n = this.q ? 6 : 4,
      l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
      j = Math.min(0.26, l * 0.04)
    let p = a
    for (let i = 1; i <= n; i++) {
      const t = i / n,
        r = i === n ? [0, 0, 0] : this.fx.rnd(j),
        q: V3 = [a[0] + (b[0] - a[0]) * t + r[0], a[1] + (b[1] - a[1]) * t + r[1], a[2] + (b[2] - a[2]) * t + r[2]]
      this.fx.beam(p, q, life * 0.8, [c[0] * 0.8, c[1] * 0.8, c[2]], wd * 0.45)
      p = q
    }
  }
  /** Drukgolf van de Singularity */
  wave(p: V3) {
    this.fx.light(p, [6, 3.6, 1.2], 14, 0.5)
    this.fx.ring(p, [1, 0.6, 0.2], 26, 90, 0.42)
    this.fx.ring([p[0], p[1] - 0.8, p[2]], [0.3, 0.26, 0.22], 14, 26, 0.7, 0.6)
    const d = Math.hypot(p[0] - this.cam.position.x, p[1] - this.cam.position.y, p[2] - this.cam.position.z)
    // van binnenuit gezien zou de gloed het hele beeld vullen
    if (d > 3) this.fx.part(p, [0, 0, 0], 0.3, [1, 0.62, 0.22], 1.8, 0.6, 4, 0, 0)
    else this.flash = [0.22, 0.13, 0.04]
    this.shake = Math.min(1.4, this.shake + Math.max(0, 1.1 - d / 14))
  }
  stepProjs(dt: number) {
    const L = (this.fx.lights = this.fx.lights.filter(l => l.life < 90))
    for (const [id, q] of this.projs) {
      q.t += dt
      q.next -= dt
      if (q.t > 27) {
        this.endProj(id)
        continue
      }
      const p = q.p
      if (!q.hover) q.v[1] -= ((FALL[q.kind] * this.col.g) / 22) * dt
      p[0] += q.v[0] * dt
      p[1] += q.v[1] * dt
      p[2] += q.v[2] * dt
      q.o.position.set(p[0], p[1], p[2])
      const l = Math.hypot(...q.v)
      if (q.kind >= K.grenade && q.kind <= K.shrapnel) {
        if (l > 0.5) q.o.rotation.x += dt * l * 1.4
      } else if (q.kind === K.crystal && q.hover) {
        /* zit vast aan zijn vlak */
      } else if (l > 1 && q.kind !== 1) q.o.quaternion.setFromUnitVectors(new V(0, 0, 1), new V(q.v[0] / l, q.v[1] / l, q.v[2] / l))
      else {
        q.o.rotation.y += dt * (q.kind === 1 ? 30 : 3)
        if (q.kind === 3) q.o.position.y += Math.sin(q.t * 4) * 0.04
      }
      const at: V3 = [p[0], p[1], p[2]]
      if (q.kind >= K.plasma) this.glowProj(q, at, L)
      else if (q.kind >= 2) {
        L.push({ p: at, c: q.hover ? [3 + Math.sin(q.t * 12) * 1.5, 0.5, 0.3] : [5, 2, 0.6], r: 6, t: 0, life: 99 })
        const b: V3 = l > 1 ? [p[0] - (q.v[0] / l) * 0.3, p[1] - (q.v[1] / l) * 0.3, p[2] - (q.v[2] / l) * 0.3] : at
        this.fx.part(b, [0, 0, 0], 0.05, q.hover ? [1, 0.1, 0.05] : [1, 0.6, 0.25], 4, q.hover ? 0.28 : 0.26, 0.2, 0, 0)
        if (q.next <= 0 && !q.hover) {
          q.next = 0.022
          this.fx.part(b, this.fx.rnd(0.4), 0.5 + Math.random() * 0.5, [0.16, 0.15, 0.14], 0.42, 0.07, 0.42, -0.4, 1)
          this.fx.part(b, [-q.v[0] * 0.1, -q.v[1] * 0.1, -q.v[2] * 0.1], 0.16, [1, 0.45, 0.12], 2.4, 0.16, 0.03, 0, 0)
        }
      } else if (q.kind === 0) {
        L.push({ p: at, c: [2, 2.6, 3.4], r: 6, t: 0, life: 99 })
        this.fx.part(at, [0, 0, 0], 0.05, [0.6, 0.8, 1], 5, 0.34, 0.3, 0, 0)
        if (q.next <= 0) {
          q.next = 0.02
          this.fx.part(at, this.fx.rnd(1.5), 0.25, [0.5, 0.75, 1], 2.5, 0.07, 0.01, 0, 0)
        }
      } else if (q.next <= 0) {
        q.next = 0.015
        this.fx.part(at, [0, 0, 0], 0.18, [1, 0.4, 0.08], 2.2, 0.12, 0.02, 0, 0)
      }
    }
  }
  private glowProj(q: { o: T.Object3D; kind: number; v: V3; t: number; hover: boolean; next: number }, at: V3, L: Fx['lights']) {
    const f = this.fx,
      go = q.next <= 0,
      add = (c: V3, r: number, p = at) => L.push({ p, c, r, t: 0, life: 99 })
    if (q.kind === K.plasma || (q.kind === K.field && !q.hover)) {
      const k = q.kind === K.field ? 1.7 : 1
      add([1.5 * k, 0.2, 0.65 * k], 4.5)
      f.part(at, [0, 0, 0], 0.05, [1, 0.16, 0.5], 4.5, 0.21 * k, 0.17 * k, 0, 0)
      f.part(at, [0, 0, 0], 0.05, [1, 0.75, 0.9], 4, 0.08 * k, 0.07 * k, 0, 0)
      if (go) {
        q.next = 0.03
        f.part(at, f.rnd(0.7), 0.22, [1, 0.12, 0.42], 1.8, 0.07 * k, 0.015, 0, 0)
      }
    } else if (q.kind === K.field) {
      const u = q.o.userData.u as Record<string, { value: number }>,
        k = Math.min(1, q.t * 5) * Math.min(1, Math.max(0, (3 - q.t) * 2.5))
      q.o.children[0].visible = true
      q.o.quaternion.identity()
      q.o.scale.set(2.45 * Math.min(1, 0.3 + q.t * 4), 1, 2.45 * Math.min(1, 0.3 + q.t * 4))
      u.uK.value = k
      add([1.7 * k, 0.2 * k, 0.7 * k], 6, [at[0], at[1] + 0.7, at[2]])
      if (go) {
        q.next = 0.035
        const a = Math.random() * 6.283,
          r = Math.sqrt(Math.random()) * 2.2
        f.part(
          [at[0] + Math.cos(a) * r, at[1] + 0.04, at[2] + Math.sin(a) * r],
          [0, 0.7 + Math.random() * 1.4, 0],
          0.5 + Math.random() * 0.4,
          [1, 0.14, 0.45],
          2.4,
          0.05 + Math.random() * 0.05,
          0.01,
          -0.5,
          0
        )
      }
    } else if (q.kind >= K.grenade && q.kind <= K.shrapnel) {
      const blink = Math.sin(q.t * (8 + q.t * 14)) > 0 ? 1 : 0.25
      f.part(at, [0, 0, 0], 0.04, [1, 0.75, 0.12], 3 * blink, q.kind === K.shrapnel ? 0.1 : 0.15, 0.1, 0, 0)
      if (q.kind !== K.shrapnel) add([2 * blink, 1.4 * blink, 0.2], 3)
      if (go && !q.hover) {
        q.next = 0.035
        f.part(at, f.rnd(0.2), 0.4, [0.16, 0.15, 0.13], 0.32, 0.04, 0.16, -0.3, 1)
      }
    } else if (q.kind === K.crystal) {
      const b = q.hover ? 0.7 + 0.3 * Math.sin(q.t * 5) : 1
      q.o.scale.setScalar(q.hover ? Math.min(1.15, 0.5 + q.t * 5) : 0.6)
      add([0.3 * b, 2.2 * b, 0.6 * b], 3.6)
      if (go) {
        q.next = q.hover ? 0.3 : 0.03
        f.part(at, f.rnd(0.5), 0.5, [0.1, 1, 0.3], 1.8, 0.04, 0.008, 0, 0)
      }
    } else {
      const k = q.hover ? Math.min(1, q.t * 4) : 0,
        s = q.hover ? 0.2 + 0.4 * k + Math.sin(q.t * 30) * 0.012 : 0.16
      q.o.scale.setScalar(s * (q.hover && q.t > 1.45 ? Math.max(0.1, 1 - (q.t - 1.45) * 3.6) : 1))
      q.o.rotation.set(0.45, q.t * 2, 0.2)
      add([2 + 2 * k, 1.1 + 1 * k, 0.35], 6 + 4 * k)
      f.part(at, [0, 0, 0], 0.05, [1, 0.5, 0.12], 1.2 + k, 0.5 + 0.9 * k, 0.5 + 0.9 * k, 0, 0)
      if (go) {
        q.next = 0.02
        const d = new V(Math.random() - 0.5, (Math.random() - 0.5) * 0.8, Math.random() - 0.5).normalize(),
          R0 = q.hover ? 2 + Math.random() * 3.6 : 0.5,
          sp = q.hover ? -R0 * 2.7 : 0.5
        f.part(
          [at[0] + d.x * R0, at[1] + d.y * R0, at[2] + d.z * R0],
          [d.x * sp, d.y * sp, d.z * sp],
          0.36,
          [1, 0.6, 0.2],
          2.6,
          0.02,
          0.012,
          0,
          q.hover ? 2 : 0
        )
      }
    }
  }
  /** Schot van een speler: mondingsvuur, stralen en inslagen */
  shot(id: number, me: boolean, w: number, alt: boolean, a: V3, ends: { p: V3; n: V3; hit: number }[]) {
    const ac = this.actors.get(id),
      col = WCOL
    let m = a
    if (me) this.fp.kick = [0.35, 1.1, 1.25, 1.2, 0.45, 1.1, 0.16, 0.95, 1.4][w]
    else if (ac) ac.recoil = w === W.tether ? 0.2 : 1
    if (me ? this.fp.wep === w : ac?.mesh.visible) m = this.muzzle(id, me) ?? a
    if (w === W.tether) {
      const e = ends[0]
      this.fx.light(m, [0.9, 0.45, 2.2], 5, 0.13)
      this.fx.part(m, [0, 0, 0], 0.1, [0.55, 0.3, 1], 2.4, 0.075, 0.05, 0, 0)
      if (e) {
        this.arc(m, e.p, [0.46, 0.18, 1], 0.15, 0.05)
        if (e.hit >= 0) this.fx.sparks(e.p, [0, 0.4, 0], [0.7, 0.45, 1], 5, 4)
        else if (e.n[0] || e.n[1] || e.n[2]) this.fx.impact(e.p, e.n, w)
      }
      return
    }
    const lk = w === W.cascade ? 1.8 : 5
    this.fx.light(m, [col[w][0] * lk, col[w][1] * lk, col[w][2] * lk], 7, 0.09)
    this.fx.part(m, [0, 0, 0], 0.06, col[w], me ? 3 : 5, w ? 0.3 : 0.17, 0.12, 0, 3)
    this.fx.part(m, [0, 0, 0], 0.05, col[w], 3, w ? 0.28 : 0.16, 0.1, 0, 0)
    if (w === W.payload || w === W.geode || w === 1 || w === 2)
      this.fx.many(3, () => this.fx.part(m, this.fx.rnd(0.6), 0.5, [0.12, 0.12, 0.12], 0.3, 0.08, 0.4, -0.5, 1))
    ends.forEach((e, i) => {
      const from = alt && i > 0 && w === 3 ? ends[i - 1].p : m
      if (w === 3) {
        this.fx.beam(from, e.p, 0.75, alt ? [0.35, 0.45, 1] : [0.08, 0.55, 1], 0.085)
        this.fx.many(14, () => {
          const t = Math.random(),
            r = this.fx.rnd(0.35)
          this.fx.part(
            [from[0] + (e.p[0] - from[0]) * t, from[1] + (e.p[1] - from[1]) * t, from[2] + (e.p[2] - from[2]) * t],
            r,
            0.5 + Math.random() * 0.4,
            [0.1, 0.5, 1],
            1.6,
            0.03,
            0.005,
            0,
            0
          )
        })
      } else this.fx.beam(from, e.p, w ? 0.09 : 0.07, col[w], w ? 0.014 : 0.022)
      if (e.hit < 0 && (e.n[0] || e.n[1] || e.n[2])) this.fx.impact(e.p, e.n, w)
    })
  }
  boom(p: V3, n: V3, w: number, alt: boolean) {
    if (w < 0) {
      this.fx.sparks(p, n, w === -2 ? [1, 0.8, 0.2] : [1, 0.5, 0.2], w === -2 ? 26 : 14)
      if (w === -2) this.fx.light(p, [4, 3, 0.8], 6, 0.2)
      return
    }
    if (w === 0) {
      this.fx.light(p, [3, 4, 6], 7, 0.25)
      this.fx.part(p, [0, 0, 0], 0.18, [0.6, 0.85, 1], 7, 0.4, 1.5, 0, 0)
      this.fx.sparks(p, n, [0.6, 0.85, 1], 24, 10)
      return
    }
    if (w === W.cascade) {
      this.fx.light(p, [4, 0.5, 1.7], 5, 0.18)
      this.fx.part(p, [0, 0, 0], 0.14, [1, 0.2, 0.55], 4, 0.18, 0.62, 0, 0)
      this.fx.sparks(p, n, [1, 0.25, 0.6], 9, 6)
      if (n[0] || n[1] || n[2]) this.fx.decal(p, n, 0.16, 2, 6)
      return
    }
    if (w === W.singularity) {
      this.fx.light(p, [6, 3.3, 1.2], 16, 0.6)
      this.fx.part(p, [0, 0, 0], 0.12, [1, 0.85, 0.6], 7, 0.3, 4.6, 0, 0)
      this.fx.part(p, [0, 0, 0], 0.4, [1, 0.5, 0.14], 1.8, 0.8, 4.2, 0, 0)
      this.fx.ring(p, [1, 0.62, 0.22], 24, 70, 0.45)
      this.fx.sparks(p, [0, 0.2, 0], [1, 0.7, 0.3], 60, 20)
    } else if (w === W.geode) {
      this.fx.light(p, [0.6, 4.2, 1.2], 10, 0.35)
      this.fx.part(p, [0, 0, 0], 0.12, [0.5, 1, 0.6], 4.5, 0.4, 2, 0, 0)
      this.fx.many(46, () => {
        const v = this.fx.rnd(8)
        this.fx.part(
          p,
          [v[0] + n[0] * 5, v[1] + n[1] * 5 + 2, v[2] + n[2] * 5],
          0.4 + Math.random() * 0.6,
          [0.08, 1, 0.3],
          3.2,
          0.035,
          0.01,
          12,
          2
        )
      })
      this.fx.many(6, () => this.fx.part(p, this.fx.rnd(2), 0.8 + Math.random() * 0.5, [0.03, 0.09, 0.045], 0.6, 0.4, 1.5, -0.6, 1))
    } else this.fx.boom(p, n, w === W.payload && alt ? 0.62 : alt ? 1.05 : 1)
    // schroeiplek op het dichtstbijzijnde vlak, niet in de lucht
    for (const d of [
      [-n[0] * 0.5, -n[1] * 0.5, -n[2] * 0.5],
      [0, -1.6, 0]
    ] as V3[]) {
      const h = this.col.ray(p, d)
      if (h.t >= 1 || h.inside) continue
      const at: V3 = [p[0] + d[0] * h.t, p[1] + d[1] * h.t, p[2] + d[2] * h.t],
        hn: V3 = [h.n[0], h.n[1], h.n[2]]
      this.fx.decal(at, hn, this.fit(at, hn, 1.9), 1, 14)
      break
    }
    const d = Math.hypot(p[0] - this.cam.position.x, p[1] - this.cam.position.y, p[2] - this.cam.position.z)
    this.shake = Math.min(1.6, this.shake + Math.max(0, 1.3 - d / 16))
  }
  /** Eigen wapen: zwaait mee met lopen en kijken, schopt terug bij een schot */
  viewModel(dt: number, on: boolean, wep: number, speed: number, ground: boolean, dyaw: number, dpitch: number, charge: number) {
    const f = this.fp
    f.group.visible = on
    if (!on) return
    if (wep !== f.wep) {
      if (f.sw > 0 && f.sw < 2) f.sw = Math.max(0, f.sw - dt * 9)
      if (f.sw <= 0) {
        f.wep = wep
        f.gun.geometry = this.A.guns[wep].geo
        f.gmat.uniforms.tA.value = this.A.guns[wep].a
        f.gmat.uniforms.tB.value = this.A.guns[wep].b
      }
    } else f.sw = Math.min(1, f.sw + dt * 7)
    f.kick = Math.max(0, f.kick - dt * (f.kick > 0.5 ? 7 : 3.4))
    if (ground) f.bob += dt * Math.min(speed, 12) * 0.95
    const amp = ground ? Math.min(1, speed / 10) : 0.25,
      bx = Math.sin(f.bob) * 0.008 * amp,
      by = -Math.abs(Math.cos(f.bob)) * 0.009 * amp,
      k = 1 - Math.exp(-dt * 10)
    f.swayX += (Math.max(-0.05, Math.min(0.05, dyaw * 0.5)) - f.swayX) * k
    f.swayY += (Math.max(-0.04, Math.min(0.04, dpitch * 0.5)) - f.swayY) * k
    const w = f.wep,
      base = [
        [0.15, -0.165, -0.4],
        [0.155, -0.185, -0.36],
        [0.185, -0.215, -0.33],
        [0.15, -0.17, -0.36],
        [0.155, -0.185, -0.35],
        [0.16, -0.19, -0.35],
        [0.155, -0.18, -0.35],
        [0.165, -0.2, -0.34],
        [0.18, -0.185, -0.24]
      ][w],
      kb = f.kick * f.kick,
      dn = (1 - f.sw) * 0.32,
      O = new V(
        base[0] + bx + f.swayX * 0.5,
        base[1] + by - dn - f.swayY * 0.5 - kb * 0.008 + Math.sin(this.time * 1.3) * 0.002,
        base[2] + kb * 0.075
      ),
      pt =
        f.swayY * 0.8 + kb * [0.03, 0.1, 0.12, 0.13, 0.03, 0.11, 0.01, 0.1, 0.14][w] - dn * 1.6 + charge * Math.sin(this.time * 70) * 0.012,
      yw = f.swayX * 0.9 + 0.035,
      d = new V(-Math.sin(yw) * Math.cos(pt), Math.sin(pt), -Math.cos(yw) * Math.cos(pt)),
      u = new V(0, 1, 0).addScaledVector(d, -d.y).normalize()
    const P = f.poser
    for (const [b, s] of [
      [4, -1],
      [11, 1]
    ]) {
      P.P[b].set(s * 0.06, -0.26, 0.12)
      P.P[b + 1].set(s * 0.2, -0.3, 0.1)
      P.R[b].identity()
    }
    P.arms(O, d, u, w)
    P.done()
    f.gun.matrix.copy(P.gun)
    f.gun.matrixWorldNeedsUpdate = true
    const c = this.cam.position
    this.ambient(c.x, c.y, c.z, f.mat.uniforms.uAmb.value as T.Vector3[])
    f.mat.uniforms.uLift.value = f.gmat.uniforms.uLift.value = 0.06
    ;(f.gmat.uniforms.uGlow.value as T.Vector3).set(charge * 0.35, charge * 0.45, charge * 0.6)
  }
  render(dt: number) {
    const r = this.r
    r.info.reset()
    this.fx.flush(this.cam, dt, this.LP, this.LC)
    for (const m of this.parts) {
      const b = m.geometry.boundingBox!
      m.renderOrder = -0.9 + Math.min(0.8, b.distanceToPoint(this.cam.position) * 0.008)
      m.material = this.partMat[this.caps.some(c => c.w > 0 && b.distanceToPoint(capAt.set(c.x, c.y, c.z)) < 4) ? 0 : 1]
    }
    const asp = this.W / this.H
    if (Math.abs(this.cam.aspect - asp) > 1e-4) {
      this.cam.aspect = this.fpCam.aspect = asp
    }
    this.cam.updateProjectionMatrix()
    this.fpCam.fov = asp < 1.2 ? 60 : 50
    this.fpCam.updateProjectionMatrix()
    // wapen en armen hangen aan de camera en gaan in dezelfde tekenbeurt mee: een tweede beurt kost een telefoon
    // het hele beeld opnieuw laden en opslaan
    this.fp.group.matrix.copy(this.cam.matrixWorld)
    this.fp.group.matrixWorldNeedsUpdate = true
    this.timer.begin()
    r.setRenderTarget(this.hdr)
    r.setClearColor(0x000000, 1)
    r.clear()
    r.render(this.scene, this.cam)
    if (!this.hdr.samples) {
      const g = r.getContext() as WebGL2RenderingContext
      g.invalidateFramebuffer(g.FRAMEBUFFER, [g.DEPTH_ATTACHMENT])
    }
    const P = this.post,
      go = (m: Mat, to: T.WebGLRenderTarget | null) => {
        this.tri.material = m
        r.setRenderTarget(to)
        r.render(this.pscene, this.pcam)
      }
    let src = this.hdr
    this.bl.forEach((b, i) => {
      P.down.uniforms.t.value = src.texture
      P.down.uniforms.px.value.set(1 / src.width, 1 / src.height)
      P.down.uniforms.th.value = i ? 0 : 1.0
      go(P.down, b)
      src = b
    })
    for (let i = this.bl.length - 1; i > 0; i--) {
      const b = this.bl[i]
      P.up.uniforms.t.value = b.texture
      P.up.uniforms.px.value.set(0.5 / b.width, 0.5 / b.height)
      P.up.uniforms.k.value = 0.85
      go(P.up, this.bl[i - 1])
    }
    const f = P.final.uniforms
    f.t.value = this.hdr.texture
    f.tB.value = this.bl[0].texture
    f.px.value.set(1 / this.hdr.width, 1 / this.hdr.height)
    f.uT.value = this.time % 10
    f.uHurt.value = this.hurt
    f.uLow.value = this.low
    f.uZoom.value = this.zoom
    f.uFlash.value.set(...this.flash)
    f.uSharp.value = this.scale < 0.85 ? 0.19 : 0.12
    f.uBloom.value = 0.3
    go(P.final, null)
    this.timer.end()
  }
}
/** Kan de videokaart in 11-11-10 bits tekenen, ook met gladde randen? */
function smallHdr(r: T.WebGLRenderer) {
  const g = r.getContext() as WebGL2RenderingContext
  if (!g.getExtension('EXT_color_buffer_float')) return false
  const n = g.getInternalformatParameter(g.RENDERBUFFER, g.R11F_G11F_B10F, g.SAMPLES) as Int32Array | null
  return !!n && [...n].some(x => x >= 4)
}
const amb6 = () => [0, 1, 2, 3, 4, 5].map(() => new V(0.1, 0.1, 0.1))
const capAt = new V()
function chunks(g: T.BufferGeometry, S: number) {
  const ix = g.index!.array,
    P = g.attributes.position.array,
    m = new Map<string, number[]>()
  for (let i = 0; i < ix.length; i += 3) {
    const x = (P[ix[i] * 3] + P[ix[i + 1] * 3] + P[ix[i + 2] * 3]) / 3,
      z = (P[ix[i] * 3 + 2] + P[ix[i + 1] * 3 + 2] + P[ix[i + 2] * 3 + 2]) / 3,
      k = Math.floor(x / S) + ',' + Math.floor(z / S)
    let a = m.get(k)
    if (!a) m.set(k, (a = []))
    a.push(ix[i], ix[i + 1], ix[i + 2])
  }
  return [...m.values()].map(a => {
    const o = new T.BufferGeometry()
    for (const k of Object.keys(g.attributes)) o.setAttribute(k, g.attributes[k])
    o.setIndex(a)
    const b = new T.Box3(),
      v = new V()
    for (const i of a) b.expandByPoint(v.fromArray(P as unknown as number[], i * 3))
    o.boundingBox = b
    o.boundingSphere = b.getBoundingSphere(new T.Sphere())
    return o
  })
}
let rg: T.BufferGeometry | null = null,
  dg: T.BufferGeometry | null = null
function rocketGeo() {
  return (rg ??= new T.LatheGeometry(
    [
      [0, 0.3],
      [0.03, 0.24],
      [0.05, 0.14],
      [0.05, -0.16],
      [0.035, -0.2],
      [0.05, -0.26],
      [0, -0.26]
    ]
      .map(p => new T.Vector2(p[0], p[1]))
      .reverse(),
    10
  ).rotateX(Math.PI / 2))
}
let ng: T.BufferGeometry | null = null,
  gg: T.BufferGeometry | null = null
/** Granaat: korte patroon met een kraag */
function nadeGeo() {
  return (ng ??= new T.LatheGeometry(
    [
      [0, -0.1],
      [0.05, -0.1],
      [0.055, -0.03],
      [0.066, -0.02],
      [0.066, 0.02],
      [0.052, 0.03],
      [0.046, 0.07],
      [0, 0.105]
    ].map(p => new T.Vector2(p[0], p[1])),
    10
  ).rotateX(Math.PI / 2))
}
/** Tros van vijf puntige kristallen op een vlak */
function gemGeo() {
  if (gg) return gg
  const P: number[] = [],
    N: number[] = []
  for (const [tx, tz, h, w] of [
    [0, 0, 0.42, 0.075],
    [0.5, 0.15, 0.3, 0.055],
    [-0.42, 0.35, 0.27, 0.05],
    [-0.15, -0.55, 0.32, 0.055],
    [0.45, -0.5, 0.2, 0.045]
  ]) {
    const d = new V(tx, 1, tz).normalize(),
      a = new V(1, 0, 0).cross(d).normalize(),
      b = new V().crossVectors(d, a),
      ring = (y: number, k: number) =>
        [0, 1, 2, 3, 4].map(i =>
          d
            .clone()
            .multiplyScalar(y)
            .addScaledVector(a, Math.cos(i * 1.2566) * w * k)
            .addScaledVector(b, Math.sin(i * 1.2566) * w * k)
        ),
      lo = ring(-0.03, 0.7),
      hi = ring(h * 0.7, 1),
      top = d.clone().multiplyScalar(h),
      tri = (x: T.Vector3, y: T.Vector3, z: T.Vector3) => {
        const n = y.clone().sub(x).cross(z.clone().sub(x)).normalize(),
          c = x.clone().add(y).add(z).divideScalar(3),
          s = n.dot(c.sub(d.clone().multiplyScalar(c.dot(d)))) < 0
        for (const q of s ? [x, z, y] : [x, y, z]) {
          P.push(q.x, q.y, q.z)
          N.push(s ? -n.x : n.x, s ? -n.y : n.y, s ? -n.z : n.z)
        }
      }
    for (let i = 0; i < 5; i++) {
      const j = (i + 1) % 5
      tri(lo[i], lo[j], hi[j])
      tri(lo[i], hi[j], hi[i])
      tri(hi[i], hi[j], top)
    }
  }
  gg = new T.BufferGeometry()
  gg.setAttribute('position', new T.Float32BufferAttribute(P, 3))
  gg.setAttribute('normal', new T.Float32BufferAttribute(N, 3))
  gg.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((P.length / 3) * 2), 2))
  return gg
}
function discGeo() {
  if (dg) return dg
  const s = new T.Shape()
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * 6.283,
      r = i % 2 ? 0.17 : 0.23
    if (i) s.lineTo(Math.cos(a + (i % 2 ? 0.1 : 0)) * r, Math.sin(a) * r)
    else s.moveTo(r, 0)
  }
  return (dg = new T.ExtrudeGeometry(s, { depth: 0.02, bevelEnabled: false }).rotateX(Math.PI / 2))
}
function kitGeo(t: string): { g: T.BufferGeometry; glow: boolean }[] {
  const b = (x: number, y: number, z: number, px = 0, py = 0, pz = 0) => new T.BoxGeometry(x, y, z).translate(px, py, pz)
  if (t === 'health')
    return [
      { g: b(0.44, 0.3, 0.2), glow: false },
      { g: b(0.16, 0.045, 0.215), glow: true },
      { g: b(0.045, 0.16, 0.215), glow: true },
      { g: b(0.16, 0.03, 0.03, 0, 0.18), glow: false }
    ]
  if (t === 'mega')
    return [
      { g: new T.CylinderGeometry(0.13, 0.13, 0.46, 14), glow: true },
      { g: new T.CylinderGeometry(0.18, 0.2, 0.1, 14).translate(0, -0.27, 0), glow: false },
      { g: new T.CylinderGeometry(0.2, 0.18, 0.1, 14).translate(0, 0.27, 0), glow: false },
      ...[0, 1, 2, 3].map(i => ({ g: b(0.03, 0.5, 0.03, Math.cos(i * 1.57) * 0.165, 0, Math.sin(i * 1.57) * 0.165), glow: false }))
    ]
  const big = t === 'bigarmor',
    s = big ? 1.5 : 1,
    p = new T.SphereGeometry(0.24 * s, 12, 7, 0, Math.PI, 0.35, 1.6).scale(1, 1.15, 0.6)
  const sh = new T.SphereGeometry(0.15 * s, 10, 5, 0, 6.283, 0, 1.5)
  return big
    ? [
        { g: p, glow: false },
        { g: p.clone().rotateY(Math.PI), glow: false },
        { g: sh.clone().translate(0.38, 0.14, 0), glow: false },
        { g: sh.clone().translate(-0.38, 0.14, 0), glow: false },
        { g: b(0.1, 0.22, 0.03, 0, 0.02, 0.225), glow: true },
        { g: b(0.3, 0.03, 0.03, 0, -0.2, 0.2), glow: true }
      ]
    : [
        { g: sh.scale(1.25, 1.1, 1), glow: false },
        { g: b(0.3, 0.035, 0.2, 0, -0.01), glow: true }
      ]
}
function fleshKit() {
  const N = 64,
    a = new Uint8Array(N * N * 4),
    b = new Uint8Array(N * N * 4)
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4,
        r = Math.hypot(x - 31.5, y - 31.5) / 32,
        n = Math.sin(x * 0.9) * Math.sin(y * 1.1 + x * 0.3) * 0.5 + Math.random() * 0.5
      const bone = r < 0.26,
        mar = r < 0.12
      const c = bone ? (mar ? [60, 18, 16] : [168, 160, 150]) : r < 0.82 ? [118 + n * 44, 14 + n * 14, 12 + n * 10] : [52, 8, 7]
      a.set([c[0], c[1], c[2], 0], i)
      b.set([128 + n * 46, 128 - n * 46, bone && !mar ? 90 : 62, bone && !mar ? 220 : 0], i)
    }
  const mk = (d: Uint8Array, s: boolean) => {
    const t = new T.DataTexture(d, N, N)
    if (s) t.colorSpace = T.SRGBColorSpace
    t.magFilter = T.LinearFilter
    t.minFilter = T.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.needsUpdate = true
    return t
  }
  // stomp: vleesrand met een metalen bot in het midden
  const P: number[] = [0, 0.75, 0],
    U: number[] = [0.5, 0.5],
    I: number[] = [],
    R = [
      [0.2, 0.72],
      [0.24, 0.1],
      [0.62, 0.22],
      [0.95, -0.02],
      [1.05, -0.5]
    ],
    M = 14
  R.forEach(([r, h], j) => {
    for (let i = 0; i < M; i++) {
      const t = (i / M) * 6.283,
        k = j > 1 ? 1 + Math.sin(i * 4.7 + j) * 0.14 : 1,
        hh = h + (j > 1 ? Math.sin(i * 3.1 + j * 2) * 0.12 : 0)
      P.push(Math.cos(t) * r * k, hh, Math.sin(t) * r * k)
      U.push(0.5 + Math.cos(t) * Math.min(0.49, r * 0.47), 0.5 + Math.sin(t) * Math.min(0.49, r * 0.47))
    }
  })
  for (let i = 0; i < M; i++) {
    I.push(0, 1 + ((i + 1) % M), 1 + i)
    for (let j = 0; j < R.length - 1; j++) {
      const p = 1 + j * M + i,
        q = 1 + j * M + ((i + 1) % M)
      I.push(p, q, p + M, q, q + M, p + M)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(U, 2))
  g.setIndex(I)
  g.computeVertexNormals()
  const c = new T.IcosahedronGeometry(1, 2),
    p = c.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      k = 1 + 0.3 * Math.sin(x * 4 + 1) * Math.sin(y * 5) + 0.2 * Math.sin(z * 7 + x * 3)
    p.setXYZ(i, x * k * 1.3, y * k * 0.8, z * k)
  }
  c.computeVertexNormals()
  const u = c.attributes.uv
  for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 2 + 0.3, u.getY(i) * 0.16 + 0.1)
  return { a: mk(a, true), b: mk(b, false), stump: g, chunk: c }
}
