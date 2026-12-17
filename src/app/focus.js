// Focus hand-offs between the shell's parts. The nav registers itself here, and a page hands focus
// to it from its edge (Left with a sidebar, Up with a top bar, see navOnLeft() in ui/theme.js).
import { focusActivePage } from '../state/pages.js'

let nav = null
export const setNavHandle = (handle) => {
  nav = handle
}

// False when no nav is drawn (a page without chrome), so the caller can keep focus.
export const focusNav = () => {
  if (!nav || !nav.available()) return false
  nav.focus()
  return true
}

// Focus on one of the nav's entries by key, for a nav style that can (the top bar). False otherwise, so
// the caller can fall back. The style picks the key up as it takes focus, and a key nobody took soon
// after is dropped so a later visit enters as usual.
let wanted = null
export const focusNavEntry = (key) => {
  if (!nav || !nav.available() || !nav.takesEntry()) return false
  wanted = { key, at: Date.now() }
  nav.focus()
  return true
}
export const takeNavEntry = () => {
  const w = wanted
  wanted = null
  return w && Date.now() - w.at < 2000 ? w.key : null
}

export { focusActivePage }
