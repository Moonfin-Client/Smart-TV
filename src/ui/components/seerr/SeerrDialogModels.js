// The state behind the Seerr dialogs: where a request goes and the advanced rows, the request
// sheet's chips and quota line, the report form's pickers and the requester line.
import $L from '../../../services/i18n.js'

const defaultServer = (servers, is4k) =>
  servers.find((s) => s.server.is4k === is4k && s.server.isDefault) || servers.find((s) => s.server.is4k === is4k) || servers[0]

// Where a request goes, from the viewer's picks with each server's own defaults filling the rest.
// An anime series takes the server's anime profile and folder when it has them.
export const resolveAdvanced = (servers, picks, { is4k = false, isAnime = false } = {}) => {
  if (!servers || !servers.length) return { server: null, serverId: picks.serverId, profileId: picks.profileId, rootFolder: null, folder: null }
  const server = (picks.serverId != null && servers.find((s) => s.server.id === picks.serverId)) || defaultServer(servers, is4k)
  const { activeAnimeProfileId, activeAnimeDirectory, activeProfileId, activeDirectory } = server.server
  const folders = server.rootFolders || []
  let profileId = picks.profileId
  if (profileId == null) profileId = isAnime && activeAnimeProfileId != null ? activeAnimeProfileId : activeProfileId
  const dir = isAnime && activeAnimeDirectory ? activeAnimeDirectory : activeDirectory
  const folder = picks.rootFolderId != null ? folders.find((f) => f.id === picks.rootFolderId) : (dir && folders.find((f) => f.path === dir)) || folders[0]
  return {
    server,
    serverId: picks.serverId != null ? picks.serverId : server.server.id,
    profileId: profileId == null ? null : profileId,
    rootFolder: folder ? folder.path : null,
    folder: folder || null,
  }
}

const serverLabel = (s) => `${s.server.name}${s.server.is4k ? ' (4K)' : ''}`

// The three selector rows, each with what its picker lists.
export const advancedRows = (servers, resolved) => {
  if (!servers || !servers.length || !resolved.server) return []
  const row = (key, label, items, labelOf, selectedId) => {
    const ids = items.map((item) => item.id)
    const resolvedId = selectedId == null ? ids[0] : selectedId
    const index = ids.indexOf(resolvedId)
    const current = index >= 0 ? items[index] : items[0]
    return { key, label, labels: items.map(labelOf), ids, value: current ? labelOf(current) : '', index: Math.max(index, 0) }
  }
  return [
    row('server', $L('Server'), servers.map((s) => ({ ...s, id: s.server.id })), serverLabel, resolved.serverId),
    row('profile', $L('Quality Profile'), resolved.server.profiles || [], (p) => p.name, resolved.profileId),
    row('folder', $L('Root Folder'), resolved.server.rootFolders || [], (f) => f.path, resolved.folder ? resolved.folder.id : null),
  ]
}

// Sonarr can't add a series without a TVDB id, and when TMDB has none Seerr drops the request once
// it sends it on. A series already on Seerr from an earlier request may have one of its own.
export const needsSeriesMatch = (details) => {
  const ext = details && details.externalIds
  const media = details && details.mediaInfo
  return (ext ? ext.tvdbId : null) == null && (media ? media.tvdbId : null) == null
}

const requestTitle = (g, isTv) => (g.startIs4k && !g.toggle ? $L('Request 4K {type}') : $L('Request {type}')).replace('{type}', isTv ? $L('Series') : $L('Movie'))

// The match step as SeerrDialogLayout's matchDialog draws it: loading until Sonarr answers, failed
// (with a Retry), none found (Close alone) or the list.
export const matchState = (g) => {
  let state = 'list'
  if (g.lookupFailed) state = 'failed'
  else if (!g.matches) state = 'loading'
  else if (!g.matches.length) state = 'none'
  return { title: requestTitle(g, true), state, matches: g.matches || [], tvdbId: g.tvdbId }
}

// The request sheet as SeerrDialogLayout's requestDialog draws it. g is the dialog's state, and
// match is the Sonarr series picked in the step before, if any.
export const requestSheet = ({ g, isTv, numbers, taken, available, resolved, quota, limited, continuing, match = null }) => {
  const allowed = !g.tracks || (g.is4k ? g.tracks.fourK : g.tracks.hd)
  const valid = !isTv || (g.allSeasons
    ? continuing || !numbers.length || numbers.some((n) => !taken.has(n))
    : g.seasons.length > 0 && g.seasons.every((n) => numbers.includes(n) && !taken.has(n)))
  const loading = g.pendingViewer || Boolean(g.advanced && g.advanced.loading)
  // TV quota counts seasons and movie quota counts one per request.
  let needed = g.seasons.length
  if (g.allSeasons) needed = Math.min(Math.max(numbers.length - taken.size, 1), numbers.length)
  const blocked = limited && !!(quota.restricted || (quota.remaining != null && (isTv ? needed : 1) > quota.remaining))
  let quotaLabel = null
  if (blocked) quotaLabel = $L('Request limit reached')
  else if (limited) {
    quotaLabel = (isTv ? $L('{remaining} of {limit} season requests remaining') : $L('{remaining} of {limit} movie requests remaining'))
      .replace('{remaining}', quota.remaining == null ? 0 : quota.remaining)
      .replace('{limit}', quota.limit == null ? 0 : quota.limit)
  }
  const rows = g.advanced && !g.advanced.loading ? advancedRows(g.advanced.servers, resolved) : []
  const pickers = {}
  rows.forEach((r) => (pickers[r.key] = r))
  return {
    title: requestTitle(g, isTv),
    match,
    toggle: g.toggle,
    is4k: g.is4k,
    isTv,
    continuing,
    allSeasons: g.allSeasons,
    chips: numbers.map((n) => ({
      id: `season:${n}`,
      label: $L('S{number}').replace('{number}', n),
      selected: allowed && !taken.has(n) && g.seasons.indexOf(n) >= 0,
      available: available.indexOf(n) >= 0,
      disabled: !allowed || taken.has(n),
    })),
    advanced: g.advanced ? { expanded: g.expanded, loading: g.advanced.loading, rows } : null,
    quota: quotaLabel ? { label: quotaLabel, blocked } : null,
    canSubmit: allowed && valid && !blocked && !loading,
    resolved,
    pickers,
  }
}

// Where focus goes when Submit is unavailable: the 4K switch when the selected track needs
// opting in to, otherwise Cancel.
export const unavailableSubmitFocus = (g) => {
  const allowed = !g.tracks || (g.is4k ? g.tracks.fourK : g.tracks.hd)
  return g.toggle && !allowed ? 'quality' : 'cancel'
}

// What leaveMatches() restores. A Cancel the viewer selected while matching stays focused: a
// pointer click queues its Enter for the next tick, and moving to Submit first would submit
// instead of cancelling. Otherwise a saved Submit is only handed back when the request can still
// be submitted; if not, the sheet falls back for now, keeping sheetFocus so Submit comes back once
// the viewer fixes what blocked it.
export const restoredSheetFocus = (g, canSubmit) => {
  if (g.focusTouched && g.focus === 'cancel') return 'cancel'
  if (g.sheetFocus !== 'submit' || canSubmit) return g.sheetFocus
  return unavailableSubmitFocus(g)
}

// Picks the request sheet's focus after its viewer and advanced options finish loading. The Sonarr
// match step owns focus until leaveMatches() revalidates and hands over sheetFocus, so only
// sheetFocus changes then. A focus the viewer already touched stays put, except a disabled Submit,
// which moves to the fallback control.
export const settleRequestFocus = (g, target) => {
  g.sheetFocus = target
  if (g.matching) return
  if (g.focusTouched) {
    if (g.focus === 'submit' && target !== 'submit') g.focus = target
  } else {
    g.focus = target
  }
}

const seasonLabel = (n) => (n > 0 ? $L('Season {number}').replace('{number}', n) : $L('All Seasons'))
const episodeLabel = (n) => (n > 0 ? $L('Episode {number}').replace('{number}', n) : $L('All Episodes'))

// The report form as SeerrDialogLayout's reportDialog draws it.
export const reportSheet = ({ g, isTv, types, episodeCount }) => ({
  types,
  seasonRow: isTv && g.numbers.length ? { label: $L('Season'), value: seasonLabel(g.season) } : null,
  episodeRow: isTv && g.numbers.length && g.season > 0 ? { label: $L('Episode'), value: episodeLabel(g.episode) } : null,
  episodeLabels: Array.from({ length: episodeCount + 1 }, (_, i) => episodeLabel(i)),
  message: g.message,
  placeholder: $L("What's wrong?"),
  fieldOn: g.editing,
  canSend: g.message.trim().length > 0 && !g.submitting,
  submitting: g.submitting,
})

// Silo's report form: its categories, no season or episode pickers (the report is about the open title), and text
// required only under Other. Silo caps the text at 2000 characters, counted as code points.
export const SILO_ISSUE_MAX = 2000
const codePoints = (text) => text.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '_').length

const SILO_CATEGORY_LABELS = {
  video: () => $L('Video'),
  audio: () => $L('Audio'),
  subtitles: () => $L('Subtitles'),
  metadata: () => $L('Details or artwork'),
  version: () => $L('Wrong version or edition'),
}
// Silo's docs say a category the client doesn't know reads as Other.
export const siloCategoryLabel = (category) =>
  (Object.prototype.hasOwnProperty.call(SILO_CATEGORY_LABELS, category) ? SILO_CATEGORY_LABELS[category] : () => $L('Other'))()

// When the admins share reports with their issue tracker and list no categories, every category goes to it.
const goesToTracker = (silo, category) => {
  const only = silo.trackerCategories || []
  return !!silo.sharedWithTracker && (!only.length || only.indexOf(category) >= 0)
}

export const siloReportSheet = ({ g }) => {
  const text = g.message.trim()
  const required = g.category === 'other'
  const tooLong = codePoints(text) > SILO_ISSUE_MAX
  const label = required ? $L("What's wrong?") : $L('Details (optional)')
  let hint = null
  if (g.error) hint = g.error
  else if (tooLong) hint = $L('Keep it under {max} characters.').replace('{max}', SILO_ISSUE_MAX)
  else if (required && !text) hint = $L('Describe the issue to report it under Other.')
  return {
    types: g.silo.categories.map((c) => ({ id: `type:${c}`, label: siloCategoryLabel(c), selected: g.category === c })),
    seasonRow: null,
    episodeRow: null,
    episodeLabels: [],
    message: g.message,
    fieldLabel: label,
    placeholder: label,
    fieldOn: g.editing,
    canSend: !g.submitting && !tooLong && (!required || text.length > 0),
    submitting: g.submitting,
    hint,
    hintIsError: Boolean(g.error || tooLong),
    notice: goesToTracker(g.silo, g.category)
      ? $L("Only you and the admins can see your report in Silo. It's also sent, with your name, to the issue tracker the admins use.")
      : $L('Only you and the admins can see your report.'),
  }
}

// A random v4 UUID for a report's submission_id, which makes a retry of the same report count once. Older TVs have no
// crypto.randomUUID.
export const newSubmissionId = () => {
  const c = typeof crypto !== 'undefined' ? crypto : null
  if (c && typeof c.randomUUID === 'function') return c.randomUUID()
  const bytes = new Array(16)
  if (c && typeof c.getRandomValues === 'function') {
    const buf = new Uint8Array(16)
    c.getRandomValues(buf)
    for (let i = 0; i < 16; i++) bytes[i] = buf[i]
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256)
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = bytes.map((b) => (b + 0x100).toString(16).slice(1)).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

// What the viewer is told when Silo turned a report down.
export const siloReportError = (err) => {
  const status = err && err.status
  if (status === 404) return $L("This title isn't available to you anymore.")
  if (status === 409 && err.code === 'capability_disabled') return $L('Issues are turned off on this server.')
  if (status === 429) {
    return err.retryAfter
      ? $L("You can't report more issues right now. Try again later.")
      : $L('You have too many open issues. You can report more once some are resolved.')
  }
  // Anything else Silo refused (a duplicate open issue, a bad field) says why in its own words.
  const said = status && err.problem && typeof err.message === 'string' ? err.message.trim() : ''
  return said || $L("Couldn't report this issue. Try again.")
}

export const requestedByLabel = (request) => {
  const user = (request && request.requestedBy) || {}
  const name = user.displayName != null ? user.displayName : user.username != null ? user.username : user.email != null ? user.email : $L('Unknown')
  const label = $L('Requested by {name}').replace('{name}', name)
  return request && request.is4k ? `${label} · ${$L('4K')}` : label
}
