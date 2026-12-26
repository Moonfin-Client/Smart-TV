// Runs src/fetchFix.js as a Tizen 6.5 set and as a Tizen 6.0 one. node src/fetchFix.check.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(new URL('./fetchFix.js', import.meta.url), 'utf8')
const boot = (tizen) => {
  const fetch = () => {}
  const ctx = vm.createContext({
    navigator: { userAgent: `Mozilla/5.0 (SMART-TV; LINUX; Tizen ${tizen}) TV Safari/537.36` },
    createImageBitmap: () => {},
    fetch,
  })
  ctx.window = ctx
  vm.runInContext(source, ctx)
  return { bitmap: vm.runInContext('typeof createImageBitmap', ctx), swapped: ctx.fetch !== fetch }
}

assert.deepEqual(boot('6.5'), { bitmap: 'undefined', swapped: true })
assert.deepEqual(boot('6.0'), { bitmap: 'function', swapped: false })
