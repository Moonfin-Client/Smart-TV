// Copies the ASS (libass-wasm) worker and its files into public/, so they land next to index.html
// in the build, which is where src/utils/assRenderer.js asks for them, and gives the worker the
// player's clock. Run it after npm install. The ASS fallback font is the app's own Roboto. libpgs
// needs no worker, since it runs on the main thread.
import { appendFileSync, copyFileSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const mod = (...p) => join(root, 'node_modules', ...p)
const octopus = (f) => [mod('libass-wasm', 'dist', 'js', f), f]

const ASSETS = [
  octopus('subtitles-octopus-worker.js'),
  octopus('subtitles-octopus-worker-legacy.js'),
  octopus('subtitles-octopus-worker.wasm'),
  [join(root, 'public', 'fonts', 'Roboto-Regular.ttf'), 'ass-fallback-font.ttf'],
]

for (const [src, name] of ASSETS) copyFileSync(src, join(root, 'public', name))
const clock = readFileSync(join(root, 'scripts', 'ass-worker-clock.js'), 'utf8')
// What ass-worker-clock.js takes over or calls in the library's worker.
const WORKER_PARTS = [
  'self.getCurrentTime=',
  'self.render=',
  'self.blendRender=',
  'self.lossyRender=',
  'self.getRenderMethod=',
  'self.rafId=',
  'self._isPaused=',
  'calledMain=',
  'messageResenderTimeout=',
  'function messageResender(',
  'onmessage=',
]
for (const name of ['subtitles-octopus-worker.js', 'subtitles-octopus-worker-legacy.js']) {
  const file = join(root, 'public', name)
  const worker = readFileSync(file, 'utf8')
  const missing = WORKER_PARTS.filter((part) => !worker.includes(part))
  if (missing.length) throw new Error(`[subtitle-assets] ${name} changed upstream and lacks ${missing.join(' ')}`)
  appendFileSync(file, `\n${clock}`)
}
console.log(`[subtitle-assets] copied ${ASSETS.length} files to public/`)
