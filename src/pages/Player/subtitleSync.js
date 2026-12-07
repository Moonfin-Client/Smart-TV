// One subtitle track's sync to the audio on Silo: reads its timing, starts or follows the server's job, puts back the
// original timing, and calls `onApplied` once Silo has new cue times, so the player loads the track again. It keeps
// following after the panel closes; the player says when to give up (`keepGoing`) and drops it with dispose().

import $L from '../../services/i18n.js'
import { siloSyncJobActive, siloTimingIsOriginal } from '../../services/siloSubtitleSync.js'

const POLL_MS = 1500
const MAX_WAIT_MS = 15 * 60 * 1000
// One dropped poll isn't worth showing.
const MAX_MISSES = 3

// Silo's offset in seconds, signed, so a sync that moved nothing still reads as one.
const seconds = (ms) => `${ms > 0 ? '+' : ''}${(ms / 1000).toFixed(1)}s`

const sameTiming = (result, timing) =>
  !!result && !!timing && !siloTimingIsOriginal(timing) && result.offsetMs === timing.offsetMs && result.scale === timing.scale

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const OUTCOMES = { synced: 'synced', already_synced: 'alreadySynced', no_match: 'noMatch', failed: 'failed' }
const outcomeOf = (job) => (job && OUTCOMES[job.status]) || null

export const createSubtitleSync = ({
  api,
  fileId,
  syncKey,
  onApplied,
  onChange,
  onDone,
  keepGoing,
  pollMs = POLL_MS,
  maxWaitMs = MAX_WAIT_MS,
  wait = sleep,
  now = Date.now,
}) => {
  const my = {
    state: null,
    loading: true,
    busy: false,
    following: false,
    error: null,
    stillRunning: false,
    outcome: null,
    finishedJob: null,
    disposed: false,
  }
  const changed = () => {
    if (!my.disposed && onChange) onChange()
  }
  const jobActive = () => siloSyncJobActive(my.state && my.state.job)
  const fail = (err, stillRunning = false) => {
    my.error = err
    my.stillRunning = stillRunning
  }
  const clear = () => {
    my.error = null
    my.stillRunning = false
    my.outcome = null
    my.finishedJob = null
  }

  const follow = async () => {
    my.following = true
    changed()
    try {
      const started = now()
      let misses = 0
      while (!my.disposed && jobActive()) {
        await wait(pollMs)
        if (my.disposed || (keepGoing && !keepGoing())) return
        if (now() - started > maxWaitMs) return fail(new Error('Silo is still syncing'), true)
        try {
          my.state = await api.getSiloSubtitleSync(fileId, syncKey)
          misses = 0
        } catch (err) {
          if (++misses < MAX_MISSES) continue
          return fail(err)
        }
        changed()
      }
      if (my.disposed) return
      my.finishedJob = my.state.job
      my.outcome = outcomeOf(my.finishedJob)
      changed()
      // Still following until the track has loaded again, so Sync can't be pressed meanwhile.
      if (my.outcome === 'synced') await onApplied()
    } finally {
      my.following = false
      changed()
    }
  }

  const run = async (work) => {
    try {
      await work()
    } finally {
      if (!my.disposed && onDone) onDone(sync)
    }
  }

  const sync = {
    get state() {
      return my.state
    },
    get outcome() {
      return my.outcome
    },
    get error() {
      return my.error
    },
    get loading() {
      return my.loading
    },
    get disposed() {
      return my.disposed
    },
    inProgress: () => my.busy || my.following,
    jobActive,
    canSync: () => !my.loading && !my.busy && !my.following,
    canReset: () => sync.canSync() && !jobActive() && !!my.state && !siloTimingIsOriginal(my.state.timing),
    load: async () => {
      try {
        my.state = await api.getSiloSubtitleSync(fileId, syncKey)
        // An earlier job's result shows only while the track still has the timing it gave. Any other result (no
        // match, a failure) or a timing changed since would read as this track's state now, so the hint shows.
        const job = my.state.job
        my.outcome = outcomeOf(job) === 'synced' && sameTiming(job.result, my.state.timing) ? 'synced' : null
        my.finishedJob = my.outcome ? job : null
      } catch (err) {
        fail(err)
      }
      my.loading = false
      changed()
      // A job already running (one Silo started itself, or another viewer's) is followed too, so its result
      // reaches the player, and says how it went if the panel is closed by then.
      if (jobActive()) await run(follow)
    },
    sync: () => {
      if (!sync.canSync()) return Promise.resolve()
      return run(async () => {
        my.busy = true
        clear()
        changed()
        try {
          my.state = await api.startSiloSubtitleSync(fileId, syncKey)
        } catch (err) {
          fail(err)
          return
        } finally {
          my.busy = false
          changed()
        }
        await follow()
      })
    },
    reset: () => {
      if (!sync.canReset()) return Promise.resolve()
      return run(async () => {
        my.busy = true
        clear()
        changed()
        try {
          my.state = await api.resetSiloSubtitleTiming(fileId, syncKey, my.state && my.state.etag)
          my.outcome = 'reset'
          changed()
          // Busy until the track has loaded again, so Sync can't be pressed meanwhile.
          await onApplied()
        } catch (err) {
          // A load that failed still leaves the timing put back on Silo.
          if (my.outcome !== 'reset') fail(err)
        }
        my.busy = false
        changed()
      })
    },
    dispose: () => {
      my.disposed = true
    },
    // What the panel says: the current timing, then the job's progress, its result or the hint.
    lines: () => {
      const timing = my.state && my.state.timing
      const lines = []
      if (timing) {
        const shown = siloTimingIsOriginal(timing) ? $L('Original timing') : seconds(timing.offsetMs)
        lines.push({ text: $L('Current timing: {timing}').replace('{timing}', shown) })
      }
      lines.push({ text: noteOf(), note: true })
      return lines
    },
  }

  function noteOf() {
    if (my.loading) return $L('Loading...')
    if (my.busy && my.outcome !== 'reset') return $L('Waiting for the server')
    const job = my.state && my.state.job
    // A job given up on still reads as running, so the reason comes first.
    if (my.error) return errorText(my.error, my.stillRunning)
    if (jobActive()) return progressText(job)
    if (my.outcome) return outcomeText(my.outcome, my.finishedJob, my.state && my.state.timing)
    return $L('The server listens to the audio and moves the subtitles to match. On a long video this can take a few minutes.')
  }

  return sync
}

export const progressText = (job) => {
  const phase =
    job && job.phase === 'analyzing'
      ? $L('Listening to the audio')
      : job && job.phase === 'matching'
        ? $L('Matching the subtitles')
        : $L('Waiting for the server')
  if (!job || job.progress == null || job.phase === 'queued') return phase
  return `${phase} · ${Math.round(Math.min(Math.max(job.progress, 0), 1) * 100)}%`
}

export const outcomeText = (outcome, job, timing) => {
  if (outcome === 'synced') {
    const offsetMs = (job && job.result ? job.result.offsetMs : timing && timing.offsetMs) || 0
    return $L('Synced ({offset})').replace('{offset}', seconds(offsetMs))
  }
  if (outcome === 'alreadySynced') return $L('The subtitles already match the audio.')
  if (outcome === 'noMatch') return $L("These subtitles don't match the audio. They're probably for another release.")
  if (outcome === 'reset') return $L('Original timing restored.')
  const failure = job && job.failure
  if (failure === 'no_audio') return $L("The server can't read this video's audio.")
  if (failure === 'unavailable') return $L("The server can't sync subtitles right now. Try again later.")
  if (failure === 'subtitle_changed') return $L('The subtitles changed while they were being synced. Try again.')
  return $L("The subtitles couldn't be synced.")
}

export const errorText = (err, stillRunning) => {
  if (stillRunning) return $L('The server is still syncing. The new timing shows the next time the subtitles load.')
  if (err && err.status === 403) return $L("This account can't sync subtitles.")
  if (err && err.status === 503) return $L("The server can't sync subtitles right now. Try again later.")
  return $L("Couldn't reach the server's subtitle sync.")
}
