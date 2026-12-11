import { createEffect, on, onCleanup } from 'solid-js'
import { getStore } from '../../state/store.js'
import { navOnLeft } from '../../ui/theme.js'

// Past this the toolbar along the top fades out, so it never sits over the rows scrolled up to it.
const TOOLBAR_HIDES_AT = 24

// The toolbar along the top of a details page that scrolls under it. hide(hidden) shows or hides it,
// and follow(scroll) hides it once the page scrolls under it. A page opened over this one gets it
// back, and so does leaving, unless the page on top hid it, as Settings does while a style change
// swaps this page out under it.
export const pageToolbar = (page) => {
  const store = getStore()
  let hid = false
  const hide = (hidden) => {
    if (navOnLeft() || store.navVisible === !hidden) return
    store.navVisible = !hidden
    hid = hidden
  }
  // Laid out again under another page, the page leaves that page's nav alone.
  const follow = (scroll) => (!page || page.active()) && hide(scroll > TOOLBAR_HIDES_AT)
  if (page) createEffect(on(page.active, (a) => !a && hide(false), { defer: true }))
  onCleanup(() => hid && hide(false))
  return { hide, follow }
}
