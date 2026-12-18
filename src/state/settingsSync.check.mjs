// Self-check for what synced settings turn into on their way in and out, and for the pulls:
// node --conditions=browser src/state/settingsSync.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

stubUnloadable()
const STORAGE = 'data:text/javascript,const kept={};export const getFromStorage=async(k)=>kept[k];export const saveToStorage=async(k,v)=>{kept[k]=v}'
registerHooks({ resolve: (spec, ctx, next) => (spec === '@moonfin/platform-webos/storage' ? { url: STORAGE, shortCircuit: true } : next(spec, ctx)) })
const { profileToLocal, localToProfile, resolveFromEnvelope } = await import('./settingsSync.js')

const switches = (local) => ['Movie', 'Show', 'Season', 'Episode', 'BoxSet'].map((type) => local[`hideDetailsMediaDescription${type}`])
assert.deepEqual(switches(profileToLocal({ hideDetailsMediaDescription: true })), [true, undefined, undefined, true, undefined], 'the old switch fills in movies and episodes only')
assert.deepEqual(switches(profileToLocal({ hideDetailsMediaDescription: false })), [false, undefined, undefined, false, undefined], 'turned off too, so another device can bring the text back')
assert.deepEqual(
  switches(profileToLocal({ hideDetailsMediaDescription: true, hideDetailsMediaDescriptionMovie: false, hideDetailsMediaDescriptionShow: true })),
  [false, true, undefined, true, undefined],
  'a switch that\'s set keeps its value',
)

const resolved = resolveFromEnvelope({ tv: { hideDetailsMediaDescription: false }, global: { hideDetailsMediaDescriptionMovie: true } }, null, 'tv')
assert.equal(resolved.hideDetailsMediaDescriptionMovie, false, 'the old switch on the active profile beats a new one on global')
assert.equal(localToProfile({ detailScreenStyle: 'v10' }, ['detailScreenStyle']).detailScreenStyle, 'marquee', 'Marquee goes out by name')
assert.equal(profileToLocal({ detailScreenStyle: 'marquee' }).detailScreenStyle, 'v10', 'and comes back as v10')

const kids = resolveFromEnvelope({ global: { kidsModeShowIds: ['a'] } }, { kidsModeShowIds: ['b'], kidsModeMovieIds: ['m'] }, 'tv')
assert.deepEqual([kids.kidsModeShowIds, kids.kidsModeMovieIds, kids.kidsModeGameIds], [['a'], ['m'], []], 'a per-user pick beats the admin default, and a missing list clears')
assert.equal(localToProfile({ kidsModeShowIds: ['a'], kidsModeGrownUps: [{ userId: 'u', title: 'Mom' }] }).kidsModeShowIds, undefined, 'the picks are never pushed')
assert.equal(profileToLocal({ minimalistEpisodeDetails: true }).minimalistEpisodeDetails, true, 'Minimalist Episode Details comes in from the profile')
assert.equal(localToProfile({ minimalistEpisodeDetails: true }).minimalistEpisodeDetails, true, 'and goes out to it')

// Choices the server names differently: this app's value, the server's key and the server's value.
const named = {
  shuffleContentType: ['tv', 'shuffleContentType', 'tvshows'],
  watchedIndicatorBehavior: ['hideCount', 'watchedIndicator', 'hideUnwatched'],
  genresRowItemFilter: ['Series', 'genresRowItemFilter', 'series'],
  videoStartDelay: [0.5, 'videoStartDelay', 500],
  screensaverTimeout: [300, 'screensaverTimeout', 'm5'],
  screensaverDimmingLevel: [25, 'screensaverDimming', 25],
  enablePgsRendering: [false, 'pgsDirectPlay', false],
  favoritesRowSortBy: ['DateCreated', 'favoritesRowSortBy', 'dateAdded'],
  studiosRowSortBy: ['Random', 'studiosRowSortBy', 'random'],
}
for (const [key, [local, serverKey, wire]] of Object.entries(named)) {
  assert.equal(localToProfile({ [key]: local }, [key])[serverKey], wire, `${key} goes out as ${wire}`)
  assert.equal(profileToLocal({ [serverKey]: wire })[key], local, `${key} comes back as ${local}`)
}
assert.equal(profileToLocal({ shuffleContentType: 'shows' }).shuffleContentType, 'tv', "the admin default's word for shows reads too")
assert.equal(profileToLocal({ favoritesRowSortBy: 'DateCreated' }).favoritesRowSortBy, 'DateCreated', 'as does what this app used to send')
assert.equal(profileToLocal({ favoritesRowSortBy: 'dateEpisodeAdded' }).favoritesRowSortBy, undefined, "a sort this app doesn't offer keeps the one picked")
for (const [serverKey, key] of [['videoStartDelay', 'videoStartDelay'], ['unpauseRewindDuration', 'unpauseRewind']]) {
  assert.equal(profileToLocal({ [serverKey]: 3 })[key], 3, `the seconds an older build sent as ${serverKey} still read as seconds`)
}
assert.equal(profileToLocal({ fallbackSubtitleLanguage: 'anyLanguage' }).fallbackSubtitleLanguage, '', 'the older word for no preference')

const sortOut = (local, keys) => {
  const out = localToProfile(local, keys)
  return [out.genresRowSortBy, out.genresRowSortOrder]
}
assert.deepEqual(sortOut({ genresRowSortBy: 'DateCreated', genresRowSortOrder: 'auto' }, ['genresRowSortBy']), ['dateAdded', 'descending'], 'Auto goes out as the direction it gives, along with the sort')
assert.deepEqual(sortOut({ genresRowSortBy: 'SortName', genresRowSortOrder: 'auto' }, ['genresRowSortOrder']), ['name', 'ascending'])
const oldTv = resolveFromEnvelope({ tv: { genresRowSortBy: 'DateCreated' }, global: { genresRowSortBy: 'name', genresRowSortOrder: 'ascending' } }, null, 'tv')
assert.deepEqual([oldTv.genresRowSortBy, oldTv.genresRowSortOrder], ['DateCreated', undefined], "another profile's direction isn't laid on this one's sort")

// Pulls against a made up server, which keeps what's pushed to it.
const tv = { genresRowSortBy: 'dateAdded', genresRowSortOrder: 'descending', screensaverTimeout: 'm2', videoStartDelay: 1500 }
globalThis.window = { screen: {} }
const calls = []
let whileReading = async () => {}
globalThis.fetch = async (url, options = {}) => {
  const path = String(url).replace('http://tv.test', '')
  calls.push(path)
  let body = {}
  if (path.startsWith('/Moonfin/Ping')) body = { installed: true, settingsSyncEnabled: true }
  else if (path.startsWith('/Moonfin/Settings/Profile/')) Object.assign(tv, JSON.parse(options.body).profile)
  else if (path === '/Moonfin/Settings') {
    body = JSON.parse(JSON.stringify({ tv }))
    await whileReading()
  }
  return { ok: true, status: 200, headers: new Map(), text: async () => JSON.stringify(body), json: async () => body }
}
const settings = await import('./settings.js')
const { flushSettingsPush, pullLatestSettings, syncOnLogin } = await import('./settingsSync.js')
await syncOnLogin('http://tv.test', 'token')
assert.ok(calls.includes('/Moonfin/Ping?profile=tv'), "the admin's TV defaults are asked for")
assert.equal(settings.get('videoStartDelay'), 1.5)
assert.equal(settings.get('screensaverTimeout'), 90, '90 seconds goes out as 2 minutes, so that coming back changes nothing')
assert.deepEqual([settings.get('genresRowSortBy'), settings.get('genresRowSortOrder')], ['DateCreated', 'auto'], 'Auto stays while it gives the same direction')

tv.genresRowSortOrder = 'ascending'
settings.set('skipBackLength', 25)
whileReading = () => {
  settings.set('videoStartDelay', 4)
  return flushSettingsPush()
}
await pullLatestSettings()
whileReading = async () => {}
assert.equal(settings.get('genresRowSortOrder'), 'Ascending', "another device's change comes in")
assert.equal(tv.skipBackLength, settings.get('skipBackLength'), 'a change still waiting here goes out before the pull')
assert.equal(settings.get('videoStartDelay'), 4, "one made and sent while the answer was on its way isn't undone")
await pullLatestSettings()
assert.deepEqual([tv.videoStartDelay, settings.get('videoStartDelay')], [4000, 4])

// The old row pictures can name every row where the row types keep only the odd ones out.
const rows = { all: { type: 'modern', details: true, imageType: 'thumb' }, rows: { nextup: { imageType: 'poster' } } }
Object.assign(tv, localToProfile({ homeRowTypes: rows, homeRowImageTypes: { mediabar: 'thumb', resume: 'thumb', nextup: 'poster' } }))
await pullLatestSettings()
assert.equal(settings.get('homeRowTypes').all.imageType, 'thumb')
const { getStore } = await import('./store.js')
const version = getStore().settingsVersion
await pullLatestSettings()
assert.equal(getStore().settingsVersion, version, 'a pull that changes nothing redraws nothing')
console.log('settings sync ok')
