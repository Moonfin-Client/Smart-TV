import { createEffect, createMemo, createSignal, on, onCleanup, untrack } from 'solid-js'
import { Config } from '@solidtv/solid'
import { assignSlots } from './slots.js'

// Draws a moving window of a long list by slot (slots.js), so a move refills nodes instead of
// destroying some and building others. What already shows is filled right after the key press. The
// rest of the window is off screen and fills once the glide has ended, `batch` at a time (one by
// default), or soon after each move when moves come quicker than that.
// `wanted()` is a memo of [{ key, sort }], `shows(w)` says whether one is on screen now, and `opts` is
// `batch` plus assignSlots' options. It gives `ids()` for a <For>, `slot(id)`, `idOf(key)`, `fill()`
// to catch up at once, and `fillThen(fn)` to do that after the key press.
const REST_MS = 260
const STEP_MS = 50

// A slot handed on jumps to its new place, since gliding there would cross the screen.
const still = (fn) => {
  const was = Config.animationsEnabled
  Config.animationsEnabled = false
  try {
    fn()
  } finally {
    Config.animationsEnabled = was
  }
}

export const createPool = (wanted, shows, opts) => {
  const [slots, setSlots] = createSignal(assignSlots([], untrack(wanted), opts))
  const ids = createMemo(() => slots().map((s) => s.id).sort((a, b) => a - b), undefined, { equals: (a, b) => a.join() === b.join() })
  const maps = createMemo(() => {
    const byId = {}
    const byKey = {}
    slots().forEach((s) => (byId[s.id] = byKey[s.key] = s))
    return { byId, byKey }
  })
  const missing = (w) => !maps().byKey[w.key]
  let timer = null
  let soon = false
  let over = false
  let moved = 0
  const fill = (pick) => {
    clearTimeout(timer)
    if (!over) setSlots(assignSlots(untrack(slots), untrack(() => (pick ? wanted().filter((w) => !missing(w) || pick(w)) : wanted())), opts))
  }
  const rest = () => {
    const late = untrack(() => wanted().filter(missing))
    const now = late.slice(0, opts.batch || 1)
    still(() => fill((w) => now.indexOf(w) >= 0))
    if (late.length > now.length) timer = setTimeout(rest, STEP_MS)
  }
  // In a flush of its own, since a press's effects run together and its glide has to animate.
  const fillThen = (fn) =>
    Promise.resolve().then(() => {
      soon = false
      if (over) return
      still(() => fill(shows))
      timer = setTimeout(rest, STEP_MS)
      if (fn) fn()
    })
  createEffect(
    on(
      wanted,
      (list) => {
        const quick = Date.now() - moved < REST_MS
        moved = Date.now()
        if (soon) return
        clearTimeout(timer)
        const gone = !!opts.gone && slots().some((s) => opts.gone(s.key))
        if (!gone && !list.some(missing) && slots().length <= list.length + opts.keep) return
        soon = gone || list.some((w) => missing(w) && shows(w))
        if (soon) fillThen()
        else timer = setTimeout(rest, quick ? STEP_MS : REST_MS)
      },
      { defer: true },
    ),
  )
  onCleanup(() => {
    over = true
    clearTimeout(timer)
  })
  return { ids, slot: (id) => maps().byId[id], idOf: (key) => (maps().byKey[key] || {}).id, fill: () => fill(), fillThen }
}
