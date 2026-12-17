// The rules behind the nav's Surprise me: which questions apply, what each answer asks the server
// for, what has to be checked on the client, and the order answers are dropped in when nothing matches.

const OPEN = { all: true, any: true, either: true }
export const TYPES = { movie: 'Movie', show: 'Series', either: 'Movie,Series' }
const RELAX = ['seen', 'progress', 'time', 'genre', 'library']
const BATCH = 100
const LATER = ['library', 'genre', 'time', 'seen', 'progress']
const OPEN_ANSWERS = { library: 'all', genre: 'any', time: 'any', seen: 'either', progress: 'either' }
const TICKS_PER_MINUTE = 600000000

export const isSet = (v) => Boolean(v) && !OPEN[v]

export const stepsFor = (a, libCount) => {
  const s = ['type']
  if (libCount > 1) s.push('library')
  s.push('genre')
  if (a.type === 'movie') s.push('time')
  s.push(a.type === 'show' ? 'progress' : 'seen')
  return s
}

export const nextStep = (steps, a) => {
  for (let i = 0; i < steps.length; i++) if (!a[steps[i]]) return steps[i]
  return null
}

// A new type starts the rest over.
export const withAnswer = (a, k, v) => {
  const out = Object.assign({}, a)
  if (k === 'type' && a.type !== v) LATER.forEach((x) => delete out[x])
  out[k] = v
  return out
}

// Everything left open is answered with "doesn't matter".
export const surprised = (a, steps) => {
  const out = Object.assign({}, a)
  steps.forEach((k) => {
    if (!out[k]) out[k] = k === 'type' ? 'either' : OPEN_ANSWERS[k]
  })
  return out
}

export const queryFor = (a, skip, fields) => {
  const q = {
    IncludeItemTypes: TYPES[a.type] || TYPES.either,
    ExcludeItemTypes: 'BoxSet',
    CollapseBoxSetItems: false,
    Recursive: true,
    SortBy: 'Random',
    Limit: BATCH,
    EnableTotalRecordCount: true,
    Fields: fields,
  }
  if (!skip.library && isSet(a.library)) q.ParentId = a.library
  if (!skip.genre && isSet(a.genre)) q.Genres = a.genre
  if (!skip.seen && isSet(a.seen)) q.Filters = a.seen === 'rewatch' ? 'IsPlayed' : 'IsUnplayed'
  // Plex's unwatched filter recounts a show's episodes as all unwatched, so whether a show was started
  // is only told on the client, and the show question sends no played filter.
  // A random batch on a big server rarely holds a started show, so those come newest played first and
  // get shuffled after the filter. Plex and Silo know DatePlayed and drop the field after it.
  if (!skip.progress && a.progress === 'started') {
    q.SortBy = 'DatePlayed,SeriesDatePlayed'
    q.SortOrder = 'Descending'
  }
  return q
}

const hasClientFilter = (a, skip) => (!skip.time && isSet(a.time)) || (!skip.progress && isSet(a.progress))

// The answers the server can't apply: a movie's length, and whether a show was started. `nextUp` holds the
// ids of shows in the viewer's Next Up, which counts as started where a server gives no progress (Silo).
export const clientFits = (it, a, skip, nextUp) => {
  if (!skip.time && isSet(a.time) && it.Type === 'Movie') {
    const m = Number(it.RunTimeTicks || 0) / TICKS_PER_MINUTE
    if (!m) return false
    if (a.time === 'short' && m > 90) return false
    if (a.time === 'normal' && (m <= 90 || m > 140)) return false
    if (a.time === 'long' && m <= 140) return false
  }
  if (!skip.progress && isSet(a.progress) && it.Type === 'Series') {
    const u = it.UserData || {}
    // Jellyfin says how far into a show the viewer is. Emby and Plex only count the unplayed episodes.
    const someSeen = u.PlayedPercentage > 0 || (u.UnplayedItemCount != null && it.RecursiveItemCount > u.UnplayedItemCount) ||
      Boolean(nextUp && nextUp[it.Id])
    const started = !u.Played && someSeen
    if (a.progress === 'started' ? !started : u.Played || someSeen) return false
  }
  return true
}

export const nextRelax = (a, skip) => {
  for (let i = 0; i < RELAX.length; i++) if (isSet(a[RELAX[i]]) && !skip[RELAX[i]]) return RELAX[i]
  return null
}

// How many titles match, when that's known for sure. Without client filters the server's total is it, and
// with them only a batch that held every title counts.
export const exactCount = (a, skip, batch, matches, merged) => {
  if (!hasClientFilter(a, skip) && !merged) return batch.total
  return batch.total <= batch.fetched ? matches : null
}

// The libraries that hold the type, each counted for it. A library carries `_movies` and `_shows`.
export const librariesFor = (libs, type) => libs
  .map((l) => Object.assign({}, l, { _count: type === 'movie' ? l._movies : type === 'show' ? l._shows : sum(l._movies, l._shows) }))
  .filter((l) => l._count !== 0 && !(l._count == null && l._mixed))
// A count a server wouldn't give stays unknown unless the other one says there's something.
const sum = (x, y) => (x == null || y == null ? (x == null ? y : x) || null : x + y)

export const alsoFits = (count, pos) => {
  const out = []
  for (let n = 1; n < count && out.length < 4; n++) out.push((pos + n) % count)
  return out
}
