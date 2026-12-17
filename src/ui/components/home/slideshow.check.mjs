// The media bars' shared slideshow: node --conditions=browser src/ui/components/home/slideshow.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { stubUnloadable } from '../../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const storage = fileURLToPath(new URL('../../../services/storage.js', import.meta.url))
const host = fileURLToPath(new URL('./trailerHost.js', import.meta.url))
registerHooks({
  load(url, ctx, next) {
    if (url.startsWith('file:') && fileURLToPath(url) === storage) {
      const source = 'const none = async () => null\nexport { none as initStorage, none as getFromStorage, none as saveToStorage, none as removeFromStorage, none as clearAllStorage }'
      return { format: 'module', shortCircuit: true, source }
    }
    // The real host loads the player, so the check gets one that only records what it was told.
    if (url.startsWith('file:') && fileURLToPath(url) === host) {
      return { format: 'module', shortCircuit: true, source: 'export const trailerHost = (bar, o) => globalThis.trailerHost(bar, o)' }
    }
    return next(url, ctx)
  },
})

const { createRoot, createSignal } = await import('solid-js')
const settings = await import('../../../state/settings.js')
const { setNavHandle } = await import('../../../app/focus.js')
const { createBarContext } = await import('./barContext.js')
const { createSlideshow } = await import('./slideshow.js')
settings.update({ mediaBarNewReleaseBanner: false })

let trailer = null
globalThis.trailerHost = (bar, o) => {
  trailer = { o, synced: 0, stopped: 0, focused: null, gone: false }
  trailer.sync = () => trailer.synced++
  trailer.stop = () => trailer.stopped++
  trailer.focus = (on) => (trailer.focused = on)
  trailer.destroy = () => (trailer.gone = true)
  return trailer
}

let navFocused = 0
setNavHandle({ available: () => true, focus: () => navFocused++ })

let now = 1000
Date.now = () => now

const make = (ids, opts = {}) => {
  const log = { moved: [], slides: [], fresh: 0, info: [], play: [] }
  const toItems = (list) => list.map((x) => (typeof x === 'string' ? { Id: x } : x))
  const [items, setItems] = createSignal(toItems(ids))
  const props = {
    get items() {
      return items()
    },
    onBarSlide: (it) => log.slides.push(it.Id),
    onBarInfo: (it) => log.info.push(it.Id),
    onBarPlay: (it) => log.play.push(it.Id),
  }
  return createRoot((dispose) => {
    const { bar } = createBarContext(props)
    const tick = {}
    bar.$setInterval = (fn) => {
      tick.fn = fn
      return 1
    }
    bar.$clearInterval = () => {}
    bar.root = { lng: { worldAlpha: 1 }, parent: {} }
    const show = createSlideshow(bar, props, { ...opts, moved: (it) => log.moved.push(it && it.Id), fresh: () => log.fresh++ })
    return { show, bar, log, tick, dispose, setItems: (list) => setItems(toItems(list)) }
  })
}

// A new bar starts on its first slide, tells Home and loads its labels.
const a = make(['a', 'b', 'c'], { trailer: {} })
assert.deepEqual(a.log.moved, ['a'])
assert.deepEqual(a.log.slides, ['a'])
assert.equal(a.log.fresh, 1)
assert.equal(a.bar._relLoad, 1)
// Right wraps, and Left stops at the first slide unless it's asked to wrap. Every move reaches the trailer.
a.show.go(-1)
assert.equal(a.show.cur(), 0)
a.show.go(-1, true)
assert.equal(a.show.cur(), 2)
a.show.go(1)
assert.equal(a.show.cur(), 0)
assert.equal(trailer.synced, 3)
// A trailer that ends turns the slide, and it plays the slide on screen.
trailer.o.onEnded()
assert.equal(a.show.cur(), 1)
assert.equal(trailer.o.current().Id, 'b')
// A new set goes back to its first slide.
a.setItems(['x', 'y'])
assert.equal(a.show.cur(), 0)
assert.deepEqual(a.log.moved.slice(-1), ['x'])
assert.equal(a.log.fresh, 2)
// A new set that still leads with the slide on screen keeps it as it is, labels and all.
const moves = a.log.moved.length
const synced = trailer.synced
const relVer = a.bar.relVer
a.setItems(['x', 'z'])
assert.equal(a.show.cur(), 0)
assert.equal(a.log.moved.length, moves)
assert.equal(a.log.fresh, 2)
assert.equal(trailer.synced, synced)
assert.equal(a.bar.relVer, relVer)
assert.equal(a.bar._relLoad, 3)
// The same slides again keep any slide, and one that leads with the first slide only does on it.
a.show.go(1)
a.setItems(['x', 'z'])
assert.equal(a.show.cur(), 1)
a.setItems(['x', 'q'])
assert.equal(a.show.cur(), 0)
assert.deepEqual(a.log.moved.slice(-2), ['z', 'x'])
// Focus reaches the trailer, and the trailer goes with the bar.
a.show.onFocusChanged(true)
assert.equal(a.show.focused(), true)
assert.equal(trailer.focused, true)
// The carousel skips its turns while the slide's trailer is on its way.
a.bar.trailerPreparing = true
a.tick.fn()
assert.equal(a.show.cur(), 0)
a.bar.trailerPreparing = false
a.tick.fn()
assert.equal(a.show.cur(), 1)
a.dispose()
assert.equal(trailer.gone, true)

// The shelf stops at its ends, the carousel too, and loads no labels.
const b = make(['a', 'b'], { ends: true, labels: false })
b.show.go(-1)
b.show.go(1)
b.show.go(1)
assert.equal(b.show.cur(), 1)
assert.deepEqual(b.log.moved, ['a', 'b'])
assert.equal(b.bar._relLoad, undefined)
b.show.go(-1)
b.show.onFocusChanged(true)
b.tick.fn()
b.tick.fn()
assert.equal(b.show.cur(), 1)
b.dispose()

// One slide never moves.
const c = make(['only'])
c.show.go(1)
c.show.go(-1, true)
assert.deepEqual(c.log.moved, ['only'])
c.dispose()

// Left turns back a slide, and from the first one it goes to the left nav when there's one.
const d = make(['a', 'b', 'e'], { trailer: {} })
d.show.go(1)
d.show.onLeft()
assert.equal(d.show.cur(), 0)
d.show.onLeft()
assert.equal(d.show.cur(), 0)
assert.equal(navFocused, 0)
settings.update({ navbarPosition: 'left' })
assert.equal(d.show.onLeft(), true)
assert.equal(d.show.cur(), 0)
assert.equal(navFocused, 1)
settings.update({ navbarPosition: 'top' })

// OK opens the title as it comes up, and plays it when held half a second or more.
d.show.onEnterRelease()
assert.deepEqual(d.log.info, [], 'a release without its press does nothing')
d.show.onFocusChanged(true)
assert.ok(d.bar._timer)
d.show.onEnter({})
assert.equal(d.bar._timer, null, 'the slide holds still while OK is down')
now += 499
d.show.onEnterRelease()
assert.deepEqual(d.log.info, ['a'])
assert.equal(trailer.stopped, 1)
d.show.onEnter({})
now += 300
d.show.onEnter({ repeat: true })
now += 300
d.show.onEnterRelease()
assert.deepEqual(d.log.play, ['a'], 'the remote repeating while held still counts from the press')
// An engine that doesn't flag repeats still counts the hold from the first press.
d.show.onEnter({})
now += 300
d.show.onEnter({})
now += 300
d.show.onEnterRelease()
assert.deepEqual(d.log.play, ['a', 'a'])
// Focus that moves mid press drops it.
d.show.onEnter({})
d.show.onFocusChanged(false)
d.show.onFocusChanged(true)
now += 600
d.show.onEnterRelease()
assert.deepEqual(d.log.info, ['a'])
assert.deepEqual(d.log.play, ['a', 'a'])
d.dispose()

// A title from outside the library only ever opens.
const e = make([{ Id: 'ext', _external: true }])
e.show.onEnter({})
now += 900
e.show.onEnterRelease()
assert.deepEqual(e.log.info, ['ext'])
assert.deepEqual(e.log.play, [])
e.dispose()
