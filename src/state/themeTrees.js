// Which of the active theme's layout trees draw here. A tree needs its Use the Theme's Layout switch on,
// one for the details and person pages and one for the media bar, and Kids Mode keeps its own simpler screens.
import { activeThemeId } from '../ui/theme.js'
import { resolveThemeById } from '../theme/themeRegistry.js'
import { CATALOGS, screenTree, themeTree } from '../theme/screenLayout.js'
import { isKidsMode } from '../utils/kidsMode.js'

export const SWITCH = 'themeScreenLayouts'
export const MEDIA_BAR_SWITCH = 'themeMediaBarLayout'

// Each screen's tree for one theme's screens, worked out once per theme and screen
const cache = { screens: undefined, trees: {} }
const treeOf = (screens, screen) => {
  if (cache.screens !== screens) {
    cache.screens = screens
    cache.trees = {}
  }
  if (!(screen in cache.trees)) cache.trees[screen] = CATALOGS[screen] ? screenTree(screens, screen, CATALOGS[screen]) : null
  return cache.trees[screen]
}

const screensOf = (s) => resolveThemeById(activeThemeId(s)).screens

// Which screens a theme lays out itself on this TV, for the pick prompt and the switch's rows
export const themeHasTree = (spec, screen) => Boolean(spec && CATALOGS[screen] && themeTree(spec.screens, screen, CATALOGS[screen]))
export const activeHasTree = (s, screen) => Boolean(treeOf(screensOf(s), screen))

const sameTree = (a, b) => {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((k) => sameTree(a[k], b[k]))
}

// Whether picking `to` changes what this TV draws on a screen. A theme's trees for phones don't count.
export const themeTreeChanges = (from, to, screen) => {
  const next = treeOf(to.screens, screen)
  return !!next && !sameTree(treeOf(from.screens, screen), next)
}

const treesTaken = (s, key) => s[key] === true && !isKidsMode(s)

// The details tree, or null for the picked Details Screen Style
export const detailsTree = (s) => (treesTaken(s, SWITCH) ? treeOf(screensOf(s), 'details') : null)

// The person tree, or null for the person page of the picked Details Screen Style
export const personTree = (s) => (treesTaken(s, SWITCH) ? treeOf(screensOf(s), 'person') : null)

// The media bar's tree, or null for the picked style. It draws in place of any style but Off.
export const mediaBarTree = (s) => (treesTaken(s, MEDIA_BAR_SWITCH) && s.featuredBarStyle !== 'off' ? treeOf(screensOf(s), 'mediaBar') : null)

// The style the bar is drawn as. A tree with a look draws as that look's bar, and one without runs on
// the Moonfin slideshow, so the code that sizes, times or peeks the bar treats it as that style.
export const drawnBarStyle = (s) => {
  const tree = mediaBarTree(s)
  return tree ? tree.look || 'moonfin' : s.featuredBarStyle || 'moonfin'
}

// The style the Details settings follow. A tree draws Stage's parts, so its settings are Stage's.
export const detailSettingsStyle = (s) => (detailsTree(s) ? 'v6' : s.detailScreenStyle)
