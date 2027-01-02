// Self-check for the Seerr dialogs' state and focus moves: node src/ui/components/seerr/SeerrDialogModels.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// The app's modules lean on Vite for imports without an extension.
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { matchState, needsSeriesMatch, resolveAdvanced, requestSheet, requestedByLabel, restoredSheetFocus, settleRequestFocus, unavailableSubmitFocus } = await import('./SeerrDialogModels.js')
const { moveFocus, wrapText } = await import('./SeerrDialogLayout.js')
const { textWidth } = await import('../../text.js')
const { seasonRequestTracks } = await import('../../../utils/seerrRequestRules.js')
const { hiddenSeerrItem } = await import('../../../utils/seerrStatus.js')

const server = (id, is4k, isDefault, extra = {}) => ({
  server: { id, name: `S${id}`, is4k, isDefault, activeProfileId: 10 + id, activeDirectory: `/m${id}`, ...extra },
  profiles: [{ id: 10 + id, name: 'HD' }, { id: 20 + id, name: '4K' }],
  rootFolders: [{ id: 1, path: `/m${id}` }, { id: 2, path: '/other' }],
})
const servers = [server(1, false, false), server(2, false, true), server(3, true, true, { activeAnimeProfileId: 99, activeAnimeDirectory: '/other' })]
const none = { serverId: null, profileId: null, rootFolderId: null }

let r = resolveAdvanced(servers, none, { is4k: false })
assert.equal(r.serverId, 2, 'the default HD server')
assert.equal(r.profileId, 12)
assert.equal(r.rootFolder, '/m2')
r = resolveAdvanced(servers, none, { is4k: true, isAnime: true })
assert.equal(r.serverId, 3, 'the default 4K server')
assert.equal(r.profileId, 99, 'an anime series takes the anime profile')
assert.equal(r.rootFolder, '/other')
r = resolveAdvanced(servers, { serverId: 1, profileId: 21, rootFolderId: 2 }, {})
assert.deepEqual([r.serverId, r.profileId, r.rootFolder], [1, 21, '/other'], 'picks win')
assert.equal(resolveAdvanced(null, none).server, null, "no servers sends Seerr's defaults")

const g = (over = {}) => ({ is4k: false, startIs4k: false, toggle: false, allSeasons: true, seasons: [], advanced: null, expanded: false, ...over })
const base = { isTv: true, numbers: [1, 2, 3], taken: new Set([1]), available: [1], resolved: r, quota: null, limited: false, continuing: false }
let s = requestSheet({ ...base, g: g() })
assert.equal(s.title, 'Request Series')
assert.equal(s.canSubmit, true)
assert.deepEqual(s.chips.map((c) => [c.id, c.disabled, c.available]), [['season:1', true, true], ['season:2', false, false], ['season:3', false, false]])
s = requestSheet({ ...base, isTv: false, g: g({ is4k: true, startIs4k: true }) })
assert.equal(s.title, 'Request 4K Movie', 'a 4K track button says so')
s = requestSheet({ ...base, isTv: false, g: g({ is4k: true, startIs4k: true, toggle: true }) })
assert.equal(s.title, 'Request Movie', 'the switch sheet keeps the plain title')
s = requestSheet({ ...base, g: g(), quota: { limit: 5, remaining: 1 }, limited: true })
assert.equal(s.canSubmit, false, 'all seasons needs two of one remaining')
assert.equal(s.quota.blocked, true)
s = requestSheet({ ...base, g: g({ allSeasons: false, seasons: [2] }), quota: { limit: 5, remaining: 1 }, limited: true })
assert.equal(s.canSubmit, true)
assert.equal(s.quota.label, '1 of 5 season requests remaining')

const series = {
  seerrOnly: true, canRequestHd: true, canRequest4k: true,
  details: { numberOfSeasons: 3, mediaInfo: {
    seasons: [{ seasonNumber: 1, status: 5 }, { seasonNumber: 2, status4k: 5 }],
    requests: [{ is4k: false, status: 1, seasons: [{ seasonNumber: 2 }] }],
  } },
}
assert.equal(seasonRequestTracks({ ...series, canRequestHd: false, canRequest4k: false }, 3), null)
assert.equal(seasonRequestTracks(series, 2), null, 'already requested in HD and available in 4K')
assert.equal(seasonRequestTracks(series, 4), null)
const tracks = seasonRequestTracks(series, 1)
assert.deepEqual(tracks, { hd: false, fourK: true })
const card = (over) => g({ tracks, toggle: true, allSeasons: false, seasons: [1], ...over })
s = requestSheet({ ...base, g: card() })
assert.ok(s.toggle && !s.is4k && !s.canSubmit && !s.chips[0].selected, '4K requires opting in')
assert.ok(requestSheet({ ...base, g: card({ is4k: true }), taken: new Set() }).canSubmit)
for (const seasons of [[], [1], [2, 1], [4]]) {
  assert.equal(requestSheet({ ...base, g: g({ seasons, allSeasons: false }) }).canSubmit, false, 'empty, taken or unknown season')
}
// A season card that can't be asked for opens unticked, with only the seasons still open to pick.
s = requestSheet({ ...base, g: g({ tracks: { hd: true, fourK: true }, allSeasons: false, seasons: [] }) })
assert.deepEqual([s.canSubmit, s.chips.map((c) => c.disabled)], [false, [true, false, false]])
s = requestSheet({ ...base, g: g({ tracks: { hd: false, fourK: false }, allSeasons: true }) })
assert.deepEqual([s.canSubmit, s.chips.map((c) => c.disabled)], [false, [true, true, true]], 'no right to request leaves nothing to pick')
assert.equal(requestSheet({ ...base, g: g({ pendingViewer: true }) }).canSubmit, false)
assert.equal(requestSheet({ ...base, g: g({ advanced: { loading: true, servers: null } }) }).canSubmit, false, 'advanced server details still loading')
const timedOut = requestSheet({ ...base, resolved: resolveAdvanced(null, none, { is4k: false }), g: g({ advanced: { loading: false, servers: null } }) })
assert.equal(timedOut.canSubmit, true, 'a timed-out advanced load falls back to Seerr defaults')
assert.deepEqual(timedOut.resolved, { server: null, serverId: null, profileId: null, rootFolder: null, folder: null })
assert.equal(unavailableSubmitFocus({ tracks, toggle: true, is4k: false }), 'quality', 'a 4K-only season falls to the 4K switch')
assert.equal(unavailableSubmitFocus({ tracks: { hd: true, fourK: true }, toggle: true, is4k: false }), 'cancel', 'a quota-blocked request falls to Cancel')
assert.equal(unavailableSubmitFocus({ tracks: null, toggle: false, is4k: false }), 'cancel')
let fg = { focus: 'cancel', focusTouched: false, matching: false }
settleRequestFocus(fg, 'submit')
assert.equal(fg.focus, 'submit', 'Submit gets focus once loading finishes')
fg = { focus: 'cancel', focusTouched: true, matching: false }
settleRequestFocus(fg, 'submit')
assert.equal(fg.focus, 'cancel', 'a Cancel the viewer touched stays focused')
assert.equal(fg.sheetFocus, 'submit', 'but the settled return target is Submit')
fg = { focus: 'submit', focusTouched: true, matching: false }
settleRequestFocus(fg, 'cancel')
assert.equal(fg.focus, 'cancel', 'a disabled Submit moves to the fallback')
assert.equal(fg.sheetFocus, 'cancel')
fg = { focus: 'quality', focusTouched: true, matching: false }
settleRequestFocus(fg, 'cancel')
assert.equal(fg.focus, 'quality', 'another touched control stays focused')
assert.equal(fg.sheetFocus, 'cancel', 'the return target still settles')
fg = { focus: 'next', focusTouched: false, matching: true }
settleRequestFocus(fg, 'submit')
assert.equal(fg.focus, 'next', 'matching keeps visible focus')
assert.equal(fg.sheetFocus, 'submit', 'and hands Submit to leaveMatches')
fg = { focus: 'cancel', focusTouched: false, matching: false, sheetFocus: 'cancel' }
settleRequestFocus(fg, 'submit')
assert.equal(fg.focus, 'submit', 'match-first completion focuses Submit')
assert.equal(fg.sheetFocus, 'submit', 'and restores Submit when matching is revisited')
let saved = { sheetFocus: 'submit', is4k: false, toggle: false, tracks: null }
assert.equal(restoredSheetFocus(saved, true), 'submit', 'a saved Submit returns while the request can submit')
assert.equal(restoredSheetFocus(saved, false), 'cancel', 'a saved Submit that became invalid falls to Cancel')
saved = { sheetFocus: 'submit', is4k: false, toggle: true, tracks: { hd: false, fourK: true } }
assert.equal(restoredSheetFocus(saved, false), 'quality', 'a blocked 4K-only request falls to the switch')
assert.equal(restoredSheetFocus(saved, true), 'submit')
assert.equal(restoredSheetFocus({ sheetFocus: 'cancel' }, true), 'cancel', 'another saved target stays put')
assert.equal(restoredSheetFocus({ sheetFocus: 'quality' }, false), 'quality')
assert.equal(saved.sheetFocus, 'submit', 'restoring keeps the saved target for a later retry')
assert.equal(restoredSheetFocus({ sheetFocus: 'submit', focus: 'cancel', focusTouched: true, is4k: false, toggle: false }, true), 'cancel', 'a Cancel selected while matching stays focused for the queued press')
assert.equal(restoredSheetFocus({ sheetFocus: 'submit', focus: 'cancel', focusTouched: false, is4k: false, toggle: false }, true), 'submit', 'an untouched sheet still moves to Submit')
assert.equal(restoredSheetFocus({ sheetFocus: 'submit', focus: 'next', focusTouched: true, is4k: false, toggle: false }, true), 'submit', 'a match-step-only control still returns to the sheet target')
fg = { focus: 'cancel', focusTouched: true, matching: false, sheetFocus: 'submit' }
settleRequestFocus(fg, 'submit')
assert.equal(fg.focus, 'cancel', 'a protected Cancel survives a later loading completion')
assert.equal(fg.sheetFocus, 'submit')
assert.equal(hiddenSeerrItem({ mediaInfo: { status: 1, status4k: 6 } }), true)

assert.equal(needsSeriesMatch({ externalIds: {}, mediaInfo: null }), true, 'no TVDB id anywhere')
assert.equal(needsSeriesMatch({ externalIds: { tvdbId: 5 } }), false)
assert.equal(needsSeriesMatch({ externalIds: {}, mediaInfo: { tvdbId: 7 } }), false, "Seerr's own copy counts")
assert.equal(matchState(g({ matches: null })).state, 'loading')
assert.equal(matchState(g({ matches: null, lookupFailed: true })).state, 'failed')
assert.equal(matchState(g({ matches: [] })).state, 'none')
assert.equal(matchState(g({ matches: [{ tvdbId: 1 }], tvdbId: 1 })).state, 'list')
assert.equal(matchState(g({ matches: null, is4k: true, startIs4k: true })).title, 'Request 4K Series')
s = requestSheet({ ...base, g: g(), match: { tvdbId: 1, title: 'X' } })
assert.equal(s.match.tvdbId, 1, 'the picked match rides along')

const lines = wrapText('Radarr will remove Some.Movie.2024.1080p.WEB-DL.DDP5.1.H.264-GROUPNAME from the client', 20, 'regular', 200)
assert.ok(lines.length > 2, 'a long message wraps')
assert.ok(lines.every((ln) => ln.length > 0), 'no empty lines')
assert.deepEqual(wrapText('aa cross-border', 20, 'regular', textWidth('aa cross-', 20) + 1), ['aa cross-', 'border'], 'a hyphen breaks')
assert.equal(lines.join('').replace(/ /g, ''), 'Radarr will remove Some.Movie.2024.1080p.WEB-DL.DDP5.1.H.264-GROUPNAME from the client'.replace(/ /g, ''), 'nothing lost')

assert.equal(requestedByLabel({ requestedBy: { displayName: 'Ann' } }), 'Requested by Ann')
assert.equal(requestedByLabel({ requestedBy: {}, is4k: true }), 'Requested by Unknown · 4K')

const f = [
  { id: 'a', row: 0, x: 0, y: 0, w: 600, h: 50 },
  { id: 'c1', row: 1, x: 0, y: 60, w: 80, h: 40 },
  { id: 'c2', row: 1, x: 100, y: 60, w: 80, h: 40 },
  { id: 'cancel', row: 2, x: 0, y: 120, w: 290, h: 80 },
  { id: 'submit', row: 2, x: 310, y: 120, w: 290, h: 80 },
]
assert.equal(moveFocus(f, 'a', 'down'), 'c1')
assert.equal(moveFocus(f, 'c1', 'right'), 'c2')
assert.equal(moveFocus(f, 'c2', 'right'), null, 'the row ends')
assert.equal(moveFocus(f, 'c2', 'down'), 'cancel', 'nearest by center')
assert.equal(moveFocus(f, 'submit', 'up'), 'c2')
assert.equal(moveFocus(f, 'a', 'up'), null)
assert.equal(moveFocus(f, 'gone', 'down'), 'a', 'a lost focus starts over')

console.log('SeerrDialogModels ok')
