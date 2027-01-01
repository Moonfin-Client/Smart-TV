// What the media bars share: the image addresses they ask for, the carousel timer, the new release
// labels loaded beside the slides and the details line.
import { getServerUrl, createApiForServer, api } from '../../../services/jellyfinApi.js'
import { formatDuration, getFeaturedBackdropUrl, getImageUrl, getLogoUrl } from '../../../utils/helpers.js'
import { carouselIntervalMs } from '../../../utils/carouselTiming.js'
import { loadNewReleases, newReleaseKindsOf } from '../../../utils/mediaBarNewRelease.js'
import { shell } from '../../../state/shell/shellState.js'
import * as settings from '../../../state/settings.js'
import { onScreen } from './onScreen.js'
import { detailMetaLine } from '../../../utils/detailMetaLine.js'

export const serverOf = (item) => (item && item._serverUrl) || getServerUrl()

// List titles that aren't in the library open in Seerr and have nothing to play or favorite.
export const isExternalItem = (item) => Boolean(item && (item._seerr || item._external) && !item._resolvedFromExternal)

// A score of 0 or less, or past the top of its scale, means the source has no score for the title.
export const inScale = (score, max) => (score > 0 && score <= max ? score : null)

// What a slide's details line shows: the year, the rating, the runtime and its first genres, in that
// order whatever the details Metadata Row says.
export const metaParts = (it) => {
  const runtime = it.RunTimeTicks ? formatDuration(it.RunTimeTicks) : ''
  return detailMetaLine({ item: it, year: it.ProductionYear, officialRating: it.OfficialRating, runtime: runtime === '0m' ? '' : runtime, genres: it.Genres || [] }).reduce((parts, p) => {
    if (p.id === 'genres') return parts.concat(p.genres.map((text) => ({ text })))
    if (p.id === 'year' || p.id === 'runtime') parts.push({ text: p.text })
    else if (p.id === 'parentalRating') parts.push({ text: p.text, badge: true })
    return parts
  }, [])
}

// The Moonfin bar's dot moves and text shadows, which a theme's tree bar draws with too
const DOT_T = { duration: 200, easing: 'ease' }
export const DOT_MOVE = { x: DOT_T, y: DOT_T, width: DOT_T, height: DOT_T, color: { duration: 300, easing: 'ease' } }
export const TITLE_SHADOW = { color: '#000000e6', x: 2, y: 2, blur: 12 }
export const OVERVIEW_SHADOW = { color: '#000000e6', x: 1, y: 1, blur: 6 }

export const backdropOf = (item, opts) => (item ? getFeaturedBackdropUrl(serverOf(item), item, opts) || '' : '')

// The art a theme's tree bar shows: the backdrop, or the thumb or banner it asks for, falling back to
// the backdrop and then the thumb. A list title has only its backdrop.
export const artOf = (item, opts, image) => {
  const own = (type) => (item && !item._external && (item.ImageTags || {})[type] ? imageOf(item, type, opts) : '')
  const backdrop = backdropOf(item, opts)
  if (image === 'thumb') return own('Thumb') || backdrop
  return (image === 'banner' && own('Banner')) || backdrop || own('Thumb')
}

// featured.js gives a list title its LogoUrl, and a library item falls back to the server's logo.
export const logoOf = (item) => (item ? item.LogoUrl || getLogoUrl(serverOf(item), item, { maxWidth: 800, quality: 90 }) || '' : '')

// Tagged with the item's own tag for that type, so the TV keeps the picture cached.
export const imageOf = (item, type, opts) => (item ? getImageUrl(serverOf(item), item.Id, type, { tag: (item.ImageTags || {})[type], ...opts }) || '' : '')

// The frosted glass behind the info box and arrows is a small copy of the backdrop that the server
// blurs. A list title's TMDB art has no blur, so its smallest size stands in.
export const frostOf = (item) => {
  if (!item) return ''
  if (item._external) return (item._externalBackdropUrl || '').replace(/\/w\d+\//, '/w300/')
  const url = backdropOf(item, { maxWidth: 480, quality: 60 })
  return /\/Items\/[^/]+\/Images\/Backdrop/.test(url) ? url + '&blur=3' : url
}

// The carousel only turns while the bar has focus and nothing holds it, and it skips its turns while
// the slide's trailer is on its way. A press restarts the countdown.
export const restartCarousel = (bar, step) => {
  stopCarousel(bar)
  const ms = carouselIntervalMs(settings.get('autoAdvance'), settings.get('autoAdvanceInterval'), settings.get('carouselSpeed'))
  if (!bar._focused || shell.saver || ms <= 0 || (bar.items || []).length < 2 || bar.trailerHolding) return
  bar._timer = bar.$setInterval(() => {
    if (onScreen(bar) && !shell.saver && !bar.trailerPreparing) step()
  }, ms)
}

export const stopCarousel = (bar) => {
  if (bar._timer) bar.$clearInterval(bar._timer)
  bar._timer = null
}

const releaseCache = typeof WeakMap === 'function' ? new WeakMap() : null

const NO_RELEASE = { kind: '', season: '', episode: '', first: '', count: '', unstarted: false, tagline: '' }

// A bar keeps its release labels off its reactive state, and relVer says when they changed. With
// `keep` the labels up now stay until the new ones land. A preview brings its own samples.
export const loadReleases = (bar, keep) => {
  const n = (bar._relLoad = (bar._relLoad || 0) + 1)
  if (bar.sampleReleases) {
    bar._releases = bar.sampleReleases()
    bar.relVer++
    return
  }
  if (!keep) {
    bar._releases = {}
    bar.relVer++
  }
  releasesFor(bar.items).then((r) => {
    if (n !== bar._relLoad) return
    bar._releases = r || {}
    bar.relVer++
  })
}

// The settings that change the labels but not the slides. The day windows and Hide Watched change the
// slides too, so they reach a bar with a new set.
export const labelSettingsKey = (s) => [!!s.mediaBarNewReleaseBanner, s.mediaBarNewReleaseKinds, s.mediaBarNewMovieDetail !== false].join('|')

// One slide's label as plain fields for NewReleaseLabel.
export const releaseOf = (bar, id) => {
  const r = bar._releases && bar._releases[id]
  if (!r) return NO_RELEASE
  return {
    kind: r.kind || '',
    season: r.season == null ? '' : r.season,
    episode: r.episode == null ? '' : r.episode,
    first: r.firstEpisode == null ? '' : r.firstEpisode,
    count: r.episodeCount == null ? '' : r.episodeCount,
    unstarted: r.unstarted === true,
    tagline: r.tagline || '',
  }
}

// Loaded once per slide list and shared by whichever bar shows it.
const releasesFor = (items) => {
  const s = settings.all()
  if (!s.mediaBarNewReleaseBanner || !items || !items.length) return Promise.resolve({})
  const hideWatched = s.hideWatchedInRecentRows === true
  const key = [s.mediaBarNewReleaseDays, s.mediaBarNewMovieDays, s.mediaBarNewReleaseKinds, s.mediaBarNewMovieDetail, hideWatched].join('|')
  const hit = releaseCache && releaseCache.get(items)
  if (hit && hit.key === key) return hit.p
  const apiFor = (item) => (item._serverUrl && item._serverAccessToken ? createApiForServer(item._serverUrl, item._serverAccessToken, item._serverUserId) : api)
  const p = loadNewReleases(
    items,
    { days: s.mediaBarNewReleaseDays, movieDays: s.mediaBarNewMovieDays, kinds: newReleaseKindsOf(s.mediaBarNewReleaseKinds), tagline: s.mediaBarNewMovieDetail !== false, hideWatched },
    apiFor
  ).catch(() => ({}))
  if (releaseCache) releaseCache.set(items, { key, p })
  return p
}

export { padIndex, rgbA, over, toNum, shade, glowOf, breakable } from './barMath.js'
