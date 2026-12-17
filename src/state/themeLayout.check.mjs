// Self-check for a theme's layout block, with the server and storage stubbed:
//   node --conditions=browser src/state/themeLayout.check.mjs
// The layout merges global then tv and maps through the sync mapping, skipping what this app lacks.
// A sync that picks the theme leaves the layout alone. Use its layout keeps a snapshot, writes the
// values the way a manual change does, so they go out in one push, and Restore puts them back.
// Preview draws a theme without touching settings, and Revert draws what was there before. The media
// bar's switch starts from the screens switch for settings saved before it, and each draws only its trees.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

stubUnloadable()
const src = fileURLToPath(new URL('..', import.meta.url))
const fixture = (name) => JSON.parse(readFileSync(`${src}theme/fixtures/good/${name}.theme.json`, 'utf8'))
const maximal = fixture('fixture_v2_maximal')

globalThis.__server = { envelope: null, themes: [], pushes: [] }
const STUBS = {
  'services/storage.js': `const data = (globalThis.__storage = {})
    export const getFromStorage = async (k) => (k in data ? JSON.parse(data[k]) : null)
    export const saveToStorage = async (k, v) => { data[k] = JSON.stringify(v); return true }`,
  'services/jellyfinApi.js': `export const getServerUrl = () => 'http://tv.local'
    export const getApiKey = () => 'token'
    export const getUserId = () => 'user1'
    export const getServerType = () => 'jellyfin'
    export const getAuthHeader = () => ''`,
  'services/seerrApi.js': `const s = globalThis.__server
    export const moonfinPing = async () => ({ installed: true, settingsSyncEnabled: true })
    export const getMoonfinSettings = async () => s.envelope
    export const getMoonfinResolvedProfile = async () => null
    export const getMoonfinThemes = async () => s.themes
    export const saveMoonfinProfile = async (profile, values) => { s.pushes.push({ profile, values }) }`,
  'services/serverLogger.js': `export default { init: () => {}, setEnabled: () => {}, setRecording: () => {} }`,
  'services/themeStoreApi.js': `export const fetchCatalogTheme = async () => null`,
}
registerHooks({
  load(url, ctx, next) {
    if (url.startsWith('file:')) {
      const rel = fileURLToPath(url).slice(src.length)
      if (STUBS[rel]) return { format: 'module', shortCircuit: true, source: STUBS[rel] }
    }
    return next(url, ctx)
  },
})

const settings = await import('./settings.js')
const sync = await import('./settingsSync.js')
const layout = await import('./themeLayout.js')
const { refreshServerThemes } = await import('./serverThemes.js')
const { activeThemeId, deleteStoreTheme, lc, previewTheme, saveStoreTheme, theme } = await import('../ui/theme.js')
const { parseThemeSpec } = await import('../theme/themeSpec.js')
const { getAvailableThemes } = await import('../theme/themeRegistry.js')
const { defaultSettings } = await import('../context/defaultSettings.js')
const { detailsTree, mediaBarTree, themeTreeChanges } = await import('./themeTrees.js')
// Settings saved before the media bar had its own switch take it from the screens switch.
globalThis.__storage.settings = JSON.stringify({ blurScale: 25, themeScreenLayouts: true })
await settings.loadSettings()
assert.equal(settings.get('themeMediaBarLayout'), true)

// Global, then tv over it. Mobile and desktop never count, and bottomNavbarStyle and keys outside
// SCHEMA.md's list drop out. Values come out in this app's local names and forms.
const expected = {
  navbarPosition: 'left',
  topNavbarStyle: 'atlas',
  sidebarStyle: 'mosaic',
  detailScreenStyle: 'v6',
  libraryStyle: 'docked',
  bookLibraryStyle: 'readingRoom',
  calendarStyle: 'countdown',
  featuredBarStyle: 'makd',
  backdropBlurDetail: 25,
  backdropBlurHome: 0,
  detailExpandedTabs: false,
  homeRowsPosterSize: 'xlarge',
}
assert.deepEqual(layout.themeLayoutChanges(maximal.layout, defaultSettings), expected)
const LOCAL_KEYS = Object.keys(expected).concat('homeRowsStyle', 'musicLibraryStyle', 'homeBackdropStyle', 'showHomeBackdrop', 'detailsBackdropEnabled')
const layoutOf = (s) => Object.fromEntries(LOCAL_KEYS.map((k) => [k, s[k]]))
assert.deepEqual(layout.themeLayoutChanges({ tv: { someFutureSetting: 'x', bottomNavbarStyle: 'dock', foo: 1 } }, defaultSettings), null)
assert.deepEqual(layout.themeLayoutChanges({ global: { mediaBarRowPeek: true } }, defaultSettings), { mediaBarRowPeek: true })

// A value this app lacks is skipped on its own, and the rest still apply.
assert.deepEqual(
  layout.themeLayoutChanges(
    {
      global: { navbarPosition: 'bottom', sidebarStyle: 'reel', homeRowsStyle: 'v3', detailsBackdropEnabled: 'no', calendarStyle: 'grid' },
      tv: { topNavbarStyle: 'dock', detailScreenStyle: 'gallery', mediaBarMode: 'aya', homeBackdropStyle: 'off', browsingBlur: '15' },
    },
    defaultSettings
  ),
  { sidebarStyle: 'reel', featuredBarStyle: 'aya', homeBackdropStyle: 'off', backdropBlurHome: 15 }
)
assert.equal(layout.themeLayoutChanges(null, defaultSettings), null)
assert.equal(layout.themeLayoutChanges({ global: [], tv: 'left' }, defaultSettings), null)

// Nothing to ask when every key already has the theme's value. Home's backdrop reads both settings.
assert.equal(layout.themeLayoutChanges(maximal.layout, { ...defaultSettings, ...expected }), null)
assert.equal(layout.themeLayoutChanges({ tv: { homeBackdropStyle: 'off' } }, { ...defaultSettings, showHomeBackdrop: false }), null)

// A sync that picks the theme draws it and leaves the layout and the snapshot alone.
globalThis.__server.themes = [maximal]
globalThis.__server.envelope = { global: { customThemeId: maximal.id }, tv: {} }
const before = layoutOf(settings.all())
await sync.syncOnLogin()
assert.equal(settings.get('customThemeId'), maximal.id)
assert.equal(settings.get('useMoonfinPlugin'), true)
assert.equal(theme().id, maximal.id)
assert.deepEqual(layoutOf(settings.all()), before)
await layout.loadLayoutSnapshots()
assert.equal(layout.hasLayoutSnapshot(), false)

// A theme on the server that can't be read doesn't repaint the app on every refresh.
globalThis.__server.themes = [maximal, { id: 'broken' }]
const once = theme()
await refreshServerThemes('http://tv.local', 'token')
assert.equal(theme(), once)

// Use its layout: the snapshot holds what it replaced, and the values go out in one push in wire form.
const heard = []
settings.onChange((keys) => heard.push(keys))
const spec = getAvailableThemes()[maximal.id]
await layout.applyThemeLayout(layout.themeLayoutChanges(spec.layout, settings.all()))
assert.deepEqual(heard.map((keys) => keys.slice().sort()), [Object.keys(expected).sort()])
assert.equal(layout.hasLayoutSnapshot(), true)
const stored = JSON.parse(globalThis.__storage.themeLayoutSnapshots)
assert.deepEqual(Object.keys(stored), ['http://tv.local|user1'])
assert.deepEqual(stored['http://tv.local|user1'], Object.fromEntries(Object.keys(expected).map((k) => [k, before[k]])))
assert.deepEqual(layoutOf(settings.all()), { ...before, ...expected })
assert.equal(JSON.parse(globalThis.__storage.settings || '{}').themeLayoutSnapshots, undefined)
await new Promise((r) => setTimeout(r, 1300))
assert.equal(globalThis.__server.pushes.length, 1)
assert.deepEqual(globalThis.__server.pushes[0], {
  profile: 'tv',
  values: {
    navbarPosition: 'left',
    topNavbarStyle: 'atlas',
    sidebarStyle: 'mosaic',
    mediaBarMode: 'makd',
    calendarStyle: 'countdown',
    detailsScreenBlur: '25',
    browsingBlur: '0',
    detailScreenStyle: 'stage',
    detailExpandedTabs: false,
    posterSize: 'extraLarge',
    libraryStyle: 'docked',
    bookLibraryStyle: 'readingRoom',
  },
})

// Home's backdrop writes both of its settings, and the snapshot keeps both.
await layout.applyThemeLayout({ homeBackdropStyle: 'off' })
assert.equal(settings.get('showHomeBackdrop'), false)
assert.equal(settings.get('homeBackdropStyle'), 'off')
assert.deepEqual(JSON.parse(globalThis.__storage.themeLayoutSnapshots)['http://tv.local|user1'], { homeBackdropStyle: 'fullScreen', showHomeBackdrop: true })

// Restore writes the newest snapshot back and drops it.
await layout.restoreThemeLayout()
assert.equal(settings.get('showHomeBackdrop'), true)
assert.equal(settings.get('homeBackdropStyle'), 'fullScreen')
assert.equal(layout.hasLayoutSnapshot(), false)
assert.deepEqual(JSON.parse(globalThis.__storage.themeLayoutSnapshots), {})
await layout.restoreThemeLayout()
assert.equal(settings.get('navbarPosition'), 'left')

// Keep mine on a theme whose trees would draw turns that switch off, and Restore turns it back on.
settings.update({ themeScreenLayouts: true, themeMediaBarLayout: true })
await layout.declineThemeLayout(['themeScreenLayouts'])
assert.equal(settings.get('themeScreenLayouts'), false)
assert.equal(settings.get('themeMediaBarLayout'), true)
await layout.restoreThemeLayout()
assert.equal(settings.get('themeScreenLayouts'), true)
assert.equal(settings.get('themeMediaBarLayout'), true)
assert.equal(layout.hasLayoutSnapshot(), false)

// Use one theme's layout, then Keep mine on the next: Restore brings back what was there before the first.
const beforeUse = settings.get('navbarPosition')
await layout.applyThemeLayout({ navbarPosition: beforeUse === 'left' ? 'top' : 'left' })
await layout.declineThemeLayout(['themeScreenLayouts'])
assert.equal(settings.get('themeScreenLayouts'), false)
await layout.restoreThemeLayout()
assert.equal(settings.get('navbarPosition'), beforeUse)
assert.equal(layout.hasLayoutSnapshot(), false)
settings.set('themeScreenLayouts', true)

// Preview draws a theme that isn't saved, with its own focus color, and touches no setting. Revert
// draws exactly what was there before.
settings.set('focusBorderColor', '#ffffff', { silent: true })
const saved = settings.all()
const drawn = theme()
assert.equal(drawn.focus, '#ffffffff')
const purple = parseThemeSpec(fixture('purplemax'))
previewTheme(purple)
assert.equal(theme().id, 'purplemax')
assert.equal(activeThemeId(settings.all()), 'purplemax')
assert.equal(theme().focus, lc(purple.borders.focusBorder.color))
assert.equal(settings.all(), saved)
assert.equal(getAvailableThemes().purplemax, undefined)
previewTheme(null)
const back = theme()
for (const k of ['id', 'accent', 'background', 'surface', 'focus', 'fontFamily', 'navSurface', 'cardRadius']) assert.deepEqual(back[k], drawn[k], k)
assert.equal(settings.all(), saved)

// The media bar's tree draws by its own switch, apart from the one the details and person pages share.
previewTheme(parseThemeSpec(fixture('fixture_v2_screens')))
const pagesOnly = { ...settings.all(), themeScreenLayouts: true, themeMediaBarLayout: false }
assert.ok(detailsTree(pagesOnly) && !mediaBarTree(pagesOnly), 'the pages switch leaves the media bar alone')
const barOnly = { ...settings.all(), themeScreenLayouts: false, themeMediaBarLayout: true }
assert.ok(!detailsTree(barOnly) && mediaBarTree(barOnly), 'and the media bar switch leaves the pages alone')
previewTheme(null)

const trees = fixture('fixture_v2_screens')
const reversed = Object.fromEntries(Object.entries(trees.screens.details.tv).reverse())
const other = { screens: { details: { tv: reversed, global: null, mobile: {} } } }
assert.equal(themeTreeChanges(trees, other, 'details'), false, 'only effective TV layout changes prompt')
assert.equal(themeTreeChanges(trees, { screens: { details: { global: trees.screens.details.tv } } }, 'details'), false)
assert.equal(themeTreeChanges(other, { screens: { details: { global: trees.screens.details.global } } }, 'details'), true)

await saveStoreTheme(fixture('purplemax'))
settings.set('customThemeId', 'purplemax')
const drawnWithout = settings.get('visualTheme')
await deleteStoreTheme('purplemax')
assert.deepEqual(heard.at(-1), ['customThemeId'])
assert.equal(activeThemeId(settings.all()), drawnWithout)
await sync.flushSettingsPush()
const removal = globalThis.__server.pushes.at(-1).values
assert.equal(removal.customThemeId, '', 'the cleared pick syncs')
assert.equal('visualTheme' in removal, false, 'and no built-in goes out with it')
globalThis.__server.envelope = { global: { customThemeId: 'purplemax' }, tv: { customThemeId: '' } }
await sync.syncOnLogin()
assert.equal(settings.get('customThemeId'), '', 'the next pull keeps it removed')

console.log('themeLayout checks passed')
process.exit(0)
