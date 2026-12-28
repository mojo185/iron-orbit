import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { defineConfig, type Plugin } from 'vite'

/** Maakt sw.js met een lijst van alle bestanden en hun controlegetal, zodat een update alleen ophaalt wat veranderd is */
function offline(): Plugin {
  let out = 'dist'
  const list = (d: string): string[] =>
    readdirSync(d).flatMap(f => {
      const p = join(d, f)
      return statSync(p).isDirectory() ? list(p) : [p]
    })
  return {
    name: 'offline',
    apply: 'build',
    configResolved(c) {
      out = c.build.outDir
    },
    closeBundle() {
      const files = Object.fromEntries(
        list(out)
          .filter(f => !f.endsWith('sw.js'))
          .map(f => [relative(out, f), createHash('sha1').update(readFileSync(f)).digest('hex').slice(0, 10)])
          .sort()
      )
      writeFileSync(join(out, 'sw.js'), readFileSync('src/sw.js', 'utf8').replace('__FILES__', JSON.stringify(files)))
    }
  }
}
export default defineConfig({
  base: './',
  plugins: [offline()],
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1200 }
})
