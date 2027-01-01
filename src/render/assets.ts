import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
export type Rig = {
  names: string[]
  heads: number[][]
  handTip: Record<string, number[]>
  headTop: number[]
  toe: Record<string, number[]>
}
export type Model = { geo: T.BufferGeometry; a: T.Texture; b: T.Texture; rig?: Rig }
/** Alles wat per map verschilt */
export type MapAssets = {
  id: string
  arena: T.BufferGeometry
  crane: T.BufferGeometry | null
  lm: T.Texture
  dir: T.Texture
  env: T.Texture
  probe: { G: Record<string, number>; d: Float32Array }
  lamps: { cones: number[][]; sparks: number[][] }
}
export type Assets = {
  tA: T.Texture
  tB: T.Texture
  saturn: T.Texture
  noise: T.Texture
  guns: Model[]
  /** Haalt een personage op; die blijft daarna op het toestel bewaard */
  skin: (id: string) => Promise<Model>
  /** Haalt een map op; die blijft daarna op het toestel bewaard */
  map: (id: string, crane: boolean) => Promise<MapAssets>
}
export const GUNS = ['static', 'shard', 'comet', 'longwave', 'cascade', 'payload', 'tether', 'geode', 'singularity']
const B = import.meta.env.BASE_URL + 'a/'
export async function loadAssets(r: T.WebGLRenderer, aniso: number, onp: (f: number) => void): Promise<Assets> {
  const k = new KTX2Loader().detectSupport(r),
    g = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  let done = 0,
    all = 0
  const get = async (u: string) => {
    const q = await fetch(B + u)
    if (!q.ok) throw new Error(u + ' ' + q.status)
    return q.arrayBuffer()
  }
  const track = <X>(p: Promise<X>) => {
    all++
    return p.then(x => {
      onp(++done / all)
      return x
    })
  }
  const ktx = (u: string, o: Partial<T.Texture> = {}) =>
    track(
      get(u).then(
        b =>
          new Promise<T.Texture>((ok, no) =>
            k.parse(
              b,
              t => {
                t.wrapS = t.wrapT = T.RepeatWrapping
                t.anisotropy = aniso
                Object.assign(t, o)
                t.needsUpdate = true
                ok(t)
              },
              no
            )
          )
      )
    )
  const glb = (u: string) =>
    track(
      get(u)
        .then(b => g.parseAsync(b, ''))
        .then(q => {
          let m: T.Mesh | null = null
          q.scene.updateMatrixWorld(true)
          q.scene.traverse(o => {
            if ((o as T.Mesh).isMesh && !m) m = o as T.Mesh
          })
          return m! as T.Mesh
        })
    )
  const img = (u: string) => track(get(u).then(b => createImageBitmap(new Blob([b]))))
  const json = (u: string) => track(get(u).then(b => JSON.parse(new TextDecoder().decode(b))))
  const model = async (n: string, rig: boolean): Promise<Model> => {
    const [m, a, b, j] = await Promise.all([glb(n + '.glb'), ktx(n + '_a.ktx2'), ktx(n + '_b.ktx2'), rig ? json(n + '.json') : undefined])
    return { geo: baked(m, j), a, b, rig: j }
  }
  const clamped = { wrapS: T.ClampToEdgeWrapping, wrapT: T.ClampToEdgeWrapping, anisotropy: 1 } as const
  const map = async (id: string, crane: boolean): Promise<MapAssets> => {
    const d = id + '/',
      [arena, cr, lm, dir, e0, pi, pj, lamps] = await Promise.all([
        glb(d + 'arena.glb'),
        crane ? glb(d + 'crane.glb') : null,
        ktx(d + 'lm.ktx2', clamped),
        ktx(d + 'dir.ktx2', clamped),
        img(d + 'env.png'),
        img(d + 'probe.png'),
        json(d + 'probe.json'),
        json(d + 'lamps.json')
      ])
    return {
      id,
      arena: baked(arena),
      crane: cr && baked(cr),
      lm,
      dir,
      env: envCube(r, e0),
      probe: { G: pj, d: probes(pi, pj) },
      lamps
    }
  }
  const [tA, tB, sat, ...m] = (await Promise.all([
    ktx('tiles_a.ktx2'),
    ktx('tiles_b.ktx2'),
    img('saturn.webp'),
    ...GUNS.map(n => model(n, false))
  ])) as [T.Texture, T.Texture, ImageBitmap, ...Model[]]
  const st = new T.Texture(sat)
  st.needsUpdate = true
  st.flipY = false
  st.generateMipmaps = true
  st.minFilter = T.LinearMipmapLinearFilter
  return {
    tA,
    tB,
    saturn: st,
    noise: noiseTex(),
    guns: m,
    skin: id => model('skins/' + id, true),
    map
  }
}
/** Zet samengeperste getallen om en past de schaal van het bestand toe */
function baked(m: T.Mesh, rig?: Rig): T.BufferGeometry {
  const s = m.geometry,
    o = new T.BufferGeometry(),
    v = new T.Vector3(),
    n = s.attributes.position.count,
    P = new Float32Array(n * 3),
    N = new Int8Array(n * 4),
    nm = new T.Matrix3().getNormalMatrix(m.matrixWorld)
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(s.attributes.position as T.BufferAttribute, i)
    if (!rig) v.applyMatrix4(m.matrixWorld)
    else {
      const sk = m as T.SkinnedMesh
      v.applyMatrix4(sk.bindMatrix)
      const bi = sk.skeleton?.boneInverses[0]
      if (bi) {
        v.applyMatrix4(bi)
        const h = rig.heads[rig.names.indexOf(sk.skeleton.bones[0].name.replace('.', ''))]
        v.x += h[0]
        v.y += h[1]
        v.z += h[2]
      }
    }
    P.set([v.x, v.y, v.z], i * 3)
    v.fromBufferAttribute(s.attributes.normal as T.BufferAttribute, i)
    if (!rig) v.applyMatrix3(nm)
    v.normalize().multiplyScalar(127)
    N[i * 4] = v.x
    N[i * 4 + 1] = v.y
    N[i * 4 + 2] = v.z
  }
  o.setAttribute('position', new T.BufferAttribute(P, 3))
  o.setAttribute('normal', new T.BufferAttribute(N, 4, true))
  for (const k of ['uv', 'uv1']) if (s.attributes[k]) o.setAttribute(k, s.attributes[k])
  o.setIndex(s.index)
  for (const [k, q] of [
    ['_lay', 'aLay'],
    ['_emi', 'aEm']
  ])
    if (s.attributes[k]) o.setAttribute(q, s.attributes[k])
  if (rig) {
    const sk = m as T.SkinnedMesh,
      map = sk.skeleton.bones.map(b => rig.names.indexOf(b.name.replace('.', ''))),
      a = s.attributes.skinIndex,
      J = new Uint8Array(n * 4)
    for (let i = 0; i < n * 4; i++) J[i] = map[a.array[i]]
    o.setAttribute('skinIndex', new T.BufferAttribute(J, 4))
    o.setAttribute('skinWeight', s.attributes.skinWeight)
  }
  o.computeBoundingSphere()
  o.computeBoundingBox()
  return o
}
function pixels(b: ImageBitmap) {
  const c = document.createElement('canvas')
  c.width = b.width
  c.height = b.height
  const x = c.getContext('2d', { willReadFrequently: true })!
  x.drawImage(b, 0, 0)
  return x.getImageData(0, 0, b.width, b.height).data
}
function probes(b: ImageBitmap, G: Record<string, number>) {
  const p = pixels(b),
    n = G.nx * G.ny * G.nz,
    o = new Float32Array(n * 18)
  for (let i = 0; i < n; i++)
    for (let f = 0; f < 6; f++) {
      const q = (Math.floor(i / 36) * b.width + (i % 36) * 6 + f) * 4
      for (let c = 0; c < 3; c++) {
        const v = p[q + c] / 255
        o[i * 18 + f * 3 + c] = v * v * G.k
      }
    }
  return o
}
/** Omgevingsbeeld als kubus met vervaagde niveaus, voor weerspiegeling op metaal */
function envCube(r: T.WebGLRenderer, b: ImageBitmap) {
  const p = pixels(b),
    f = new Uint16Array(b.width * b.height * 4),
    h = T.DataUtils.toHalfFloat
  for (let i = 0; i < b.width * b.height; i++) {
    for (let c = 0; c < 3; c++) {
      const v = p[i * 4 + c] / 255
      f[i * 4 + c] = h(v * v * 16)
    }
    f[i * 4 + 3] = h(1)
  }
  const t = new T.DataTexture(f, b.width, b.height, T.RGBAFormat, T.HalfFloatType)
  t.minFilter = t.magFilter = T.LinearFilter
  t.wrapS = T.RepeatWrapping
  t.needsUpdate = true
  const rt = new T.WebGLCubeRenderTarget(128, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter }),
    cam = new T.CubeCamera(0.1, 10, rt),
    s = new T.Scene()
  // zelfde assen als de Blender-panoramacamera: het midden van het beeld kijkt naar -z
  s.add(
    new T.Mesh(
      new T.BoxGeometry(5, 5, 5),
      new T.ShaderMaterial({
        glslVersion: T.GLSL3,
        side: T.BackSide,
        depthWrite: false,
        uniforms: { t: { value: t } },
        vertexShader: 'out vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader:
          'uniform sampler2D t; in vec3 d; out vec4 o; void main(){ vec3 n=normalize(d); vec2 u=vec2(.5+atan(n.x,-n.z)/6.28318,.5-asin(n.y)/3.14159); o=vec4(textureLod(t,u,0.).rgb,1.); }'
      })
    )
  )
  cam.update(r, s)
  t.dispose()
  return rt.texture
}
function noiseTex() {
  const S = 256,
    d = new Uint8Array(S * S * 2),
    g = (n: number, seed: number) => {
      const a = new Float32Array(n * n)
      let q = seed
      for (let i = 0; i < n * n; i++) {
        q = (Math.imul(q ^ (q >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0
        a[i] = (q >>> 0) / 4294967296
      }
      return a
    }
  const L = [4, 8, 16, 32].map((n, i) => [n, g(n, i * 77 + 5)] as const)
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      let v = 0,
        w = 0.5
      for (const [n, a] of L) {
        const u = (x / S) * n,
          t = (y / S) * n,
          i = Math.floor(u),
          j = Math.floor(t),
          s = (k: number) => k * k * (3 - 2 * k),
          fx = s(u - i),
          fy = s(t - j),
          A = (p: number, q: number) => a[(q % n) * n + (p % n)]
        v += w * ((A(i, j) * (1 - fx) + A(i + 1, j) * fx) * (1 - fy) + (A(i, j + 1) * (1 - fx) + A(i + 1, j + 1) * fx) * fy)
        w *= 0.55
      }
      d[(y * S + x) * 2] = Math.max(0, Math.min(255, (v / 1.0 - 0.08) * 255))
    }
  // tweede kanaal: hetzelfde patroon vier keer fijner, zodat één keer uitlezen twee schalen geeft
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) d[(y * S + x) * 2 + 1] = d[(((y * 4 + 37) % S) * S + ((x * 4 + 91) % S)) * 2]
  const t = new T.DataTexture(d, S, S, T.RGFormat)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.minFilter = T.LinearMipmapLinearFilter
  t.magFilter = T.LinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}
