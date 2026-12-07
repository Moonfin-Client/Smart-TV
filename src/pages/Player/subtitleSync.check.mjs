// Self-check of the player's subtitle sync follower: a job followed to its result and the track loaded again, polls
// that fail or run too long, a reset, and the panel's lines:
//   node --conditions=browser src/pages/Player/subtitleSync.check.mjs
import { stubUnloadable } from '../../../scripts/stubUnloadable.mjs'
import { describe, expect, jest, run, test } from '../../../scripts/jestLike.mjs'

stubUnloadable()
const { createSubtitleSync, progressText, outcomeText, errorText } = await import('./subtitleSync.js')

const timing = (offsetMs = 0) => ({ offsetMs, scale: 1 })
const job = (status, extra) => ({ id: 'j', status, phase: null, progress: null, failure: null, result: null, ...extra })
const state = (offsetMs, j) => ({ key: 'stored-11', timing: timing(offsetMs), job: j || null, etag: '"v1"' })

// `reads` are what each read of the track answers, in turn; the last one repeats.
const setup = ({ reads = [state(0)], start = state(0, job('pending')), reset, keepGoing, maxWaitMs } = {}) => {
  let clock = 0
  let n = 0
  const api = {
    getSiloSubtitleSync: jest.fn(async () => {
      const next = reads[Math.min(n++, reads.length - 1)]
      if (next instanceof Error) throw next
      return next
    }),
    startSiloSubtitleSync: jest.fn(async () => {
      if (start instanceof Error) throw start
      return start
    }),
    resetSiloSubtitleTiming: jest.fn(async () => reset || state(0)),
  }
  const onApplied = jest.fn(async () => {})
  const onDone = jest.fn()
  const sync = createSubtitleSync({
    api,
    fileId: '5',
    syncKey: 'stored-11',
    onApplied,
    onDone,
    keepGoing,
    maxWaitMs,
    wait: async (ms) => {
      clock += ms
    },
    now: () => clock,
  })
  return { sync, api, onApplied, onDone }
}
const note = (sync) => sync.lines()[sync.lines().length - 1].text

describe('a sync', () => {
  test('is followed to its result, then the track loads again', async () => {
    const { sync, api, onApplied, onDone } = setup({
      reads: [state(0), state(0, job('running', { phase: 'analyzing', progress: 0.4 })), state(-338, job('synced', { result: timing(-338) }))],
    })
    await sync.load()
    expect(sync.canSync()).toBe(true)
    expect(sync.canReset()).toBe(false)
    await sync.sync()
    expect(api.startSiloSubtitleSync.mock.calls[0]).toEqual(['5', 'stored-11'])
    expect(sync.outcome).toBe('synced')
    expect(onApplied.mock.calls.length).toBe(1)
    expect(onDone.mock.calls.length).toBe(1)
    expect(note(sync)).toBe('Synced (-0.3s)')
    expect(sync.lines()[0].text).toBe('Current timing: -0.3s')
    expect(sync.canReset()).toBe(true)
  })
  test('one already matching, or not matching, loads nothing again', async () => {
    for (const status of ['already_synced', 'no_match', 'failed']) {
      const { sync, onApplied } = setup({ reads: [state(0), state(0, job(status, { failure: 'no_audio' }))] })
      await sync.load()
      await sync.sync()
      expect(onApplied.mock.calls.length).toBe(0)
      expect(sync.canSync()).toBe(true)
    }
  })
  test('a job already running when the panel opens is followed too', async () => {
    const { sync, onApplied, onDone } = setup({ reads: [state(0, job('running')), state(120, job('synced'))] })
    await sync.load()
    expect(sync.outcome).toBe('synced')
    expect(onApplied.mock.calls.length).toBe(1)
    // Seen running in the panel, so its end is told too.
    expect(onDone.mock.calls.length).toBe(1)
  })
  test('one dropped poll is passed over, three in a row give up and Sync comes back', async () => {
    const lost = new Error('offline')
    const one = setup({ reads: [state(0), lost, state(5, job('synced'))] })
    await one.sync.load()
    await one.sync.sync()
    expect(one.sync.outcome).toBe('synced')
    const three = setup({ reads: [state(0), lost, lost, lost, state(5, job('synced'))] })
    await three.sync.load()
    await three.sync.sync()
    expect(three.sync.outcome).toBe(null)
    expect(three.sync.error).toBe(lost)
    expect(three.sync.canSync()).toBe(true)
    expect(note(three.sync)).toBe("Couldn't reach the server's subtitle sync.")
  })
  test('a job past the time limit says Silo is still on it', async () => {
    const { sync, onApplied } = setup({ reads: [state(0), state(0, job('running'))], maxWaitMs: 4000 })
    await sync.load()
    await sync.sync()
    expect(onApplied.mock.calls.length).toBe(0)
    expect(note(sync)).toBe('The server is still syncing. The new timing shows the next time the subtitles load.')
    expect(sync.canSync()).toBe(true)
  })
  test('stops following once the player moves on, and after dispose', async () => {
    let on = true
    const moved = setup({ reads: [state(0), state(0, job('running'))], keepGoing: () => on })
    await moved.sync.load()
    const done = moved.sync.sync()
    on = false
    await done
    expect(moved.onApplied.mock.calls.length).toBe(0)
    const gone = setup({ reads: [state(0, job('running'))] })
    const loading = gone.sync.load()
    gone.sync.dispose()
    await loading
    expect(gone.onApplied.mock.calls.length).toBe(0)
  })
  test('a refused start says so', async () => {
    const refused = Object.assign(new Error('no'), { status: 403 })
    const { sync } = setup({ start: refused })
    await sync.load()
    await sync.sync()
    expect(note(sync)).toBe("This account can't sync subtitles.")
    expect(sync.canSync()).toBe(true)
  })
})

describe('a reset', () => {
  test('puts back the original timing with the version read, then loads the track again', async () => {
    const { sync, api, onApplied } = setup({ reads: [state(-338, job('synced'))] })
    await sync.load()
    expect(sync.canReset()).toBe(true)
    await sync.reset()
    expect(api.resetSiloSubtitleTiming.mock.calls[0]).toEqual(['5', 'stored-11', '"v1"'])
    expect(onApplied.mock.calls.length).toBe(1)
    expect(note(sync)).toBe('Original timing restored.')
    expect(sync.lines()[0].text).toBe('Current timing: Original timing')
    expect(sync.canReset()).toBe(false)
  })
  test('an earlier result shows on opening only while the timing is the one it gave', async () => {
    const opened = async (read) => {
      const { sync } = setup({ reads: [read] })
      await sync.load()
      return sync.outcome
    }
    expect(await opened(state(-338, job('synced', { result: timing(-338) })))).toBe('synced')
    expect(await opened(state(0, job('synced', { result: timing(-338) })))).toBe(null)
    expect(await opened(state(5000, job('synced', { result: timing(-338) })))).toBe(null)
    expect(await opened(state(5000, job('no_match')))).toBe(null)
    expect(await opened(state(0, job('already_synced')))).toBe(null)
  })
  test('is pressed only when the timing was changed', async () => {
    const { sync, api } = setup()
    await sync.load()
    await sync.reset()
    expect(api.resetSiloSubtitleTiming.mock.calls.length).toBe(0)
  })
})

describe('lines', () => {
  test('progress names the phase, with the share once Silo knows it', () => {
    expect(progressText(job('pending', { phase: 'queued', progress: 0.2 }))).toBe('Waiting for the server')
    expect(progressText(job('running', { phase: 'analyzing', progress: 0.404 }))).toBe('Listening to the audio · 40%')
    expect(progressText(job('running', { phase: 'matching' }))).toBe('Matching the subtitles')
  })
  test('each failure has its own text', () => {
    expect(outcomeText('failed', job('failed', { failure: 'no_audio' }))).toBe("The server can't read this video's audio.")
    expect(outcomeText('failed', job('failed', { failure: 'subtitle_changed' }))).toBe('The subtitles changed while they were being synced. Try again.')
    expect(outcomeText('failed', job('failed', { failure: 'other' }))).toBe("The subtitles couldn't be synced.")
    expect(outcomeText('synced', job('synced', { result: timing(1250) }))).toBe('Synced (+1.3s)')
  })
  test('an error says whether the account, the server or the connection is why', () => {
    expect(errorText({ status: 403 })).toBe("This account can't sync subtitles.")
    expect(errorText({ status: 503 })).toBe("The server can't sync subtitles right now. Try again later.")
    expect(errorText(new Error('offline'))).toBe("Couldn't reach the server's subtitle sync.")
    expect(errorText(null, true)).toBe('The server is still syncing. The new timing shows the next time the subtitles load.')
  })
})

await run('subtitleSync')
