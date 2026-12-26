// Tizen 6.5 vs 6.0 and packaged vs loopback VIDAA. node src/fetchFix.check.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(new URL('./fetchFix.js', import.meta.url), 'utf8')
const boot = (tizen, platform = 'tizen', protocol = 'file:') => {
  const fetch = () => 'network'
  const ctx = vm.createContext({
    navigator: { userAgent: tizen ? `Mozilla/5.0 (SMART-TV; LINUX; Tizen ${tizen}) TV Safari/537.36` : 'VIDAA' },
    location: { protocol },
    createImageBitmap: () => {},
    fetch,
  })
  ctx.window = ctx
  // Vite inlines this constant. The browser has no Node process object.
  vm.runInContext(source.replaceAll('process.env.REACT_APP_PLATFORM', JSON.stringify(platform)), ctx)
  assert.equal(ctx.fetch('https://server.example/video'), 'network')
  return { bitmap: vm.runInContext('typeof createImageBitmap', ctx), swapped: ctx.fetch !== fetch }
}

assert.deepEqual(boot('6.5'), { bitmap: 'undefined', swapped: true })
assert.deepEqual(boot('6.0'), { bitmap: 'function', swapped: false })
for (const protocol of ['file:', 'pkgapp:']) {
  assert.deepEqual(boot(null, 'vidaa', protocol), { bitmap: 'function', swapped: true })
}
assert.deepEqual(boot(null, 'vidaa', 'http:'), { bitmap: 'function', swapped: false })
