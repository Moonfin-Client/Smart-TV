import { createEffect, createSignal, on, onCleanup, untrack } from 'solid-js'
import { isExternalItem, loadReleases, restartCarousel, stopCarousel } from './barKit.js'
import { trailerHost } from './trailerHost.js'
import { navOnLeft } from '../../theme.js'
import { focusNav } from '../../../app/focus.js'

// OK held this long plays the title rather than opening it.
const HOLD_MS = 500

// The slide position and the carousel, which every bar runs the same way. `moved` gets the slide after
// each change, `fresh` runs before Home's new slides show and `focus` as the bar gains or loses focus.
// With `trailer` options the bar gets a trailer host, and a trailer that ends turns the slide. `ends`
// stops Right and the carousel at the last slide, and `labels: false` loads no release labels.
// go(delta, wrap) goes back from the first slide to the last only with `wrap`. onLeft, onEnter and
// onEnterRelease are the bar's own keys: Left turns back and leaves for the left nav from the first
// slide, and OK opens the slide's title as it comes up, or plays it when held unless it's from
// outside the library.
export const createSlideshow = (bar, props, opts) => {
  const [cur, setCur] = createSignal(0)
  const [focused, setFocused] = createSignal(false)
  const count = () => (props.items || []).length
  // Home can hand over fewer slides before the new set resets the position.
  const index = () => Math.min(cur(), Math.max(0, count() - 1))
  const current = () => (props.items || [])[index()]
  const trailer = opts.trailer ? trailerHost(bar, { current, ...opts.trailer, onEnded: () => go(1) }) : null
  const goTo = (i) => {
    setCur(i)
    const it = untrack(current)
    if (opts.moved) opts.moved(it)
    if (it && props.onBarSlide) props.onBarSlide(it)
    if (trailer) trailer.sync()
  }
  const move = (delta, wrap) => {
    const n = count()
    if (n < 2) return
    let next = index() + delta
    if (next < 0) next = wrap ? n - 1 : 0
    else if (next >= n) next = opts.ends ? n - 1 : 0
    if (next !== index()) goTo(next)
  }
  const restart = () => restartCarousel(bar, () => move(1))
  const go = (delta, wrap) => {
    move(delta, wrap)
    restart()
  }

  let ids = []
  createEffect(
    on(
      () => props.items,
      (list) => {
        const next = (list || []).map((it) => it && it.Id)
        const same = next.length > 0 && next.length === ids.length && next.every((id, i) => id === ids[i])
        // The same slides, or a set that still leads with the first slide while it shows, keep the slide
        // on screen and its labels, so its trailer plays on.
        const keep = same || (cur() === 0 && ids.length > 0 && next.length > 0 && next[0] === ids[0])
        ids = next
        if (opts.labels !== false) loadReleases(bar, keep)
        if (same) return
        if (keep) return restart()
        if (opts.fresh) opts.fresh()
        goTo(0)
        if (bar._focused) restart()
      },
    ),
  )
  createEffect(on(() => bar.trailerHolding, restart, { defer: true }))
  onCleanup(() => {
    stopCarousel(bar)
    if (trailer) trailer.destroy()
  })

  // When OK went down on this bar, or 0 when its press began elsewhere.
  let downAt = 0
  const onFocusChanged = (has) => {
    bar._focused = has
    downAt = 0
    setFocused(has)
    if (opts.focus) opts.focus(has)
    if (has) restart()
    else stopCarousel(bar)
    if (trailer) trailer.focus(has)
  }
  const onLeft = () => {
    if (index() > 0) go(-1)
    else if (navOnLeft()) focusNav()
    return true
  }
  const onEnter = (e) => {
    // Older engines don't flag repeats, so OK counts as held from its press until its release. The
    // slide holds still meanwhile, so the release acts on the title OK went down on.
    if (!(e && e.repeat) && !downAt) {
      downAt = Date.now()
      stopCarousel(bar)
    }
    return true
  }
  const onEnterRelease = () => {
    const at = downAt
    downAt = 0
    if (!at) return true
    restart()
    const it = untrack(current)
    if (!it) return true
    if (trailer) trailer.stop()
    if (Date.now() - at >= HOLD_MS && !isExternalItem(it) && props.onBarPlay) props.onBarPlay(it)
    else if (props.onBarInfo) props.onBarInfo(it)
    return true
  }
  return { cur: index, count, current, focused, go, restart, onFocusChanged, onLeft, onEnter, onEnterRelease, trailer }
}
