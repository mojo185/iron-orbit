// Verkleint de GLB-bestanden uit /tmp/out: dubbele punten samenvoegen, getallen inkorten en meshopt-compressie
import { NodeIO, Accessor } from '@gltf-transform/core'
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { dedup, prune, quantize, reorder, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import { statSync } from 'node:fs'
await MeshoptEncoder.ready
await MeshoptDecoder.ready
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
for (const n of process.argv.slice(2)) {
  const d = await io.read('/tmp/out/' + n + '.glb')
  for (const m of d.getRoot().listMeshes())
    for (const p of m.listPrimitives()) {
      for (const s of p.listSemantics()) {
        const a = p.getAttribute(s)!
        if (s === '_LAY') a.setArray(Uint8Array.from(a.getArray()!, v => Math.round(v)))
        else if (s === '_EMI') {
          const v = a.getArray()!,
            k = a.getElementSize()
          a.setArray(Uint8Array.from(v, (x, i) => Math.round((k === 4 && i % 4 === 3 ? x : Math.sqrt(Math.max(0, x))) * 255)))
            .setNormalized(true)
            .setType(k === 4 ? Accessor.Type.VEC4 : Accessor.Type.VEC3)
        } else if (s.startsWith('COLOR')) p.setAttribute(s, null)
      }
    }
  await d.transform(
    prune({ keepAttributes: true, keepLeaves: true }),
    dedup(),
    weld(),
    quantize({
      pattern: /^(POSITION|NORMAL|TEXCOORD|JOINTS|WEIGHTS)(_\d+)?$/,
      quantizePosition: 14,
      quantizeNormal: 8,
      quantizeTexcoord: n === 'arena' || n === 'crane' ? 16 : 14
    }),
    reorder({ encoder: MeshoptEncoder, target: 'size' })
  )
  d.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
  const o = (process.env.DEST ?? 'public/a/') + n + '.glb'
  await io.write(o, d)
  const p = d.getRoot().listMeshes()[0].listPrimitives()[0]
  console.log(
    n,
    Math.round(statSync('/tmp/out/' + n + '.glb').size / 1024),
    '->',
    Math.round(statSync(o).size / 1024),
    'KB',
    p
      .listSemantics()
      .map(s => s + ':' + p.getAttribute(s)!.getArray()!.constructor.name)
      .join(' '),
    p.getIndices()!.getCount() / 3,
    'driehoeken'
  )
}
