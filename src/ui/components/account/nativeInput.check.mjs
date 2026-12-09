// Self-check for nativeInput.js's close rules with a fake page, input and clock:
//   node --conditions=browser src/ui/components/account/nativeInput.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const src = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
registerHooks({
  load(url, ctx, next) {
    if (url.startsWith('file:') && fileURLToPath(url) === join(src, 'state', 'settings.js')) {
      return { format: 'module', shortCircuit: true, source: 'export const get = () => null' }
    }
    return next(url, ctx)
  },
})

const listeners = () => {
  const on = {}
  return {
    addEventListener: (n, fn) => (on[n] = fn),
    removeEventListener: (n, fn) => on[n] === fn && delete on[n],
    fire: (n, e = {}) => on[n] && on[n](e),
  }
}
let pageFocused = true
const input = { ...listeners(), style: {}, value: '', setAttribute() {}, removeAttribute() {}, focus() {}, blur() {}, setSelectionRange() {} }
const doc = listeners()
globalThis.document = Object.assign(doc, {
  hasFocus: () => pageFocused,
  createElement: () => input,
  body: { appendChild() {} },
  querySelector: () => null,
})
globalThis.window = listeners()
let timers = []
globalThis.setTimeout = (fn) => (timers.push(fn), fn)
globalThis.clearTimeout = (fn) => (timers = timers.filter((t) => t !== fn))
const runTimers = () => {
  const due = timers
  timers = []
  due.forEach((fn) => fn())
}

const { openNativeInput } = await import('./nativeInput.js')
const open = () => {
  const log = { text: [], closed: null }
  openNativeInput({ onChange: (t) => log.text.push(t), onClose: (submitted) => (log.closed = { submitted }) })
  return log
}
const vkb = (visibility) => doc.fire('keyboardStateChange', { detail: { visibility } })

// The VKB closed by itself, with the page keeping focus, closes the field a moment later.
let log = open()
vkb(false)
assert.equal(log.closed, null)
runTimers()
assert.deepEqual(log.closed, { submitted: false })

// The voice prompt closes the VKB and takes the page's focus, then types what it heard once the page has it back.
log = open()
vkb(false)
pageFocused = false
input.fire('blur')
runTimers()
assert.equal(log.closed, null, 'held while the prompt listens')
pageFocused = true
window.fire('focus')
input.value = 'Dune'
input.fire('input')
assert.deepEqual(log.text, ['Dune'])
runTimers()
assert.deepEqual(log.closed, { submitted: false })

// The VKB coming back keeps the field open.
log = open()
vkb(false)
vkb(true)
runTimers()
assert.equal(log.closed, null)

// A blur inside the page closes it right away.
input.fire('blur')
assert.deepEqual(log.closed, { submitted: false })

console.log('nativeInput ok')
