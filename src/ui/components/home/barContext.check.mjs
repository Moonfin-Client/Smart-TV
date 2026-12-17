// A bar's labels follow their settings: node --conditions=browser src/ui/components/home/barContext.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { stubUnloadable } from '../../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const storage = fileURLToPath(new URL('../../../services/storage.js', import.meta.url))
registerHooks({
  load(url, ctx, next) {
    if (url.startsWith('file:') && fileURLToPath(url) === storage) {
      const source = 'const none = async () => null\nexport { none as initStorage, none as getFromStorage, none as saveToStorage, none as removeFromStorage, none as clearAllStorage }'
      return { format: 'module', shortCircuit: true, source }
    }
    return next(url, ctx)
  },
})

const { createRoot } = await import('solid-js')
const settings = await import('../../../state/settings.js')
const { createBarContext } = await import('./barContext.js')

const labels = createRoot(() => createBarContext({ items: [] })).bar
const bookshelf = createRoot(() => createBarContext({ items: [] })).bar
// A bar that draws labels has loaded them once with its slides.
labels._relLoad = 1

const reloads = (patch) => {
  const before = labels.relVer
  settings.update(patch)
  return labels.relVer !== before
}

// Turning the banner off, picking other kinds or dropping the tagline loads the labels again.
assert.equal(reloads({ mediaBarNewReleaseBanner: false }), true)
assert.equal(reloads({ mediaBarNewReleaseBanner: true }), true)
assert.equal(reloads({ mediaBarNewReleaseKinds: 'newSeries' }), true)
assert.equal(reloads({ mediaBarNewMovieDetail: false }), true)
// A setting the labels don't read leaves them, and so does one that brings a new set of slides.
assert.equal(reloads({ homeRowsSpacing: 'compact' }), false)
assert.equal(reloads({ mediaBarNewReleaseDays: 7 }), false)
// A bar with no labels never loads any.
assert.equal(bookshelf._relLoad, undefined)
assert.equal(bookshelf.relVer, 0)
