// Self-check of Silo's subtitle sync calls: the status kept per server and profile, a job started and read, and the
// original timing put back against the version read:
//   node --conditions=browser src/services/siloSubtitleSync.check.mjs
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'
import { describe, expect, jest, run, test } from '../../scripts/jestLike.mjs'

stubUnloadable()
const { createSiloSubtitleSync, siloCanSyncKey } = await import('./siloSubtitleSync.js')

const rejected = (promise) => promise.then(() => false, () => true)
const failure = (status) => Object.assign(new Error(`Silo error ${status}`), { status })
const headers = (etag) => ({ get: (name) => (name.toLowerCase() === 'etag' ? etag : null) })
const answer = (subtitle, etag = '"v1"') => ({ data: { subtitle }, headers: headers(etag), status: 200 })
const SUBTITLE = {
  key: 'stored-11',
  timing: { offset_ms: -338, scale: 1 },
  sync: { id: 'j1', status: 'running', phase: 'analyzing', progress: 0.4 },
}

const setup = (respond) => {
  let profile = 'p1'
  const call = jest.fn(respond)
  const api = createSiloSubtitleSync({ call, scope: () => `http://silo|${profile}` })
  return { api, call, as: (p) => (profile = p) }
}

describe('status', () => {
  test('is asked once per server and profile', async () => {
    const { api, call, as } = setup(async () => ({ state: 'available', allowed: true, external: false }))
    expect(await api.siloSubtitleSyncStatus()).toEqual({ state: 'available', allowed: true, external: false })
    await api.siloSubtitleSyncStatus()
    expect(call.mock.calls.length).toBe(1)
    expect(call.mock.calls[0][0]).toBe('/api/v2/subtitles/sync/status')
    as('p2')
    await api.siloSubtitleSyncStatus()
    expect(call.mock.calls.length).toBe(2)
  })
  test('404 is a Silo without sync and is kept; a 503 or other failure is asked again', async () => {
    let next = failure(404)
    const { api, call, as } = setup(async () => {
      throw next
    })
    expect((await api.siloSubtitleSyncStatus()).allowed).toBe(false)
    expect((await api.siloSubtitleSyncStatus()).allowed).toBe(false)
    expect(call.mock.calls.length).toBe(1)
    as('p2')
    for (const status of [503, 500]) {
      next = failure(status)
      expect(await rejected(api.siloSubtitleSyncStatus())).toBe(true)
    }
    expect(call.mock.calls.length).toBe(3)
  })
  test('a sidecar key needs `external`, and only an available, allowed sync counts', () => {
    const on = { state: 'available', allowed: true, external: false }
    expect(siloCanSyncKey(on, 'stored-1')).toBe(true)
    expect(siloCanSyncKey(on, 'external-abc')).toBe(false)
    expect(siloCanSyncKey({ ...on, external: true }, 'external-abc')).toBe(true)
    expect(siloCanSyncKey({ ...on, allowed: false }, 'stored-1')).toBe(false)
    expect(siloCanSyncKey({ ...on, state: 'disabled' }, 'stored-1')).toBe(false)
    expect(siloCanSyncKey(on, null)).toBe(false)
    expect(siloCanSyncKey(null, 'stored-1')).toBe(false)
  })
})

describe('a track', () => {
  test('a read and a start name the file and key, and keep the version', async () => {
    const { api, call } = setup(async () => answer(SUBTITLE))
    const state = await api.getSiloSubtitleSync('5', 'external-a/b')
    expect(call.mock.calls[0]).toEqual(['/api/v2/subtitles/5/sync/external-a%2Fb', { raw: true }])
    expect(state).toEqual({
      key: 'stored-11',
      timing: { offsetMs: -338, scale: 1 },
      job: { id: 'j1', status: 'running', phase: 'analyzing', progress: 0.4, failure: null, result: null },
      etag: '"v1"',
    })
    await api.startSiloSubtitleSync('5', 'stored-11')
    expect(call.mock.calls[1]).toEqual(['/api/v2/subtitles/5/sync/stored-11', { method: 'POST', raw: true }])
  })
  test('an answer without the subtitle is an error', async () => {
    const { api } = setup(async () => ({ data: {}, headers: headers(null) }))
    expect(await rejected(api.getSiloSubtitleSync('5', 'stored-11'))).toBe(true)
  })
  test('a reset sends the original timing against the version held', async () => {
    const { api, call } = setup(async () => answer({ key: 'stored-11', timing: { offset_ms: 0, scale: 1 } }, '"v2"'))
    const state = await api.resetSiloSubtitleTiming('5', 'stored-11', '"v1"')
    expect(call.mock.calls[0]).toEqual([
      '/api/v2/subtitles/5/sync/stored-11/timing',
      { method: 'PUT', raw: true, body: { offset_ms: 0, scale: 1 }, headers: { 'If-Match': '"v1"' } },
    ])
    expect(state.timing).toEqual({ offsetMs: 0, scale: 1 })
  })
  test('a stale or missing version is read again, once', async () => {
    let puts = 0
    const { api, call } = setup(async (path, { method } = {}) => {
      if (method !== 'PUT') return answer(SUBTITLE, '"v3"')
      if (++puts < 3) throw failure(puts === 1 ? 412 : 428)
      return answer(SUBTITLE)
    })
    expect(await rejected(api.resetSiloSubtitleTiming('5', 'stored-11', '"v1"'))).toBe(true)
    expect(call.mock.calls.map(([, o]) => o.method || 'GET')).toEqual(['PUT', 'GET', 'PUT'])
    expect(call.mock.calls[2][1].headers).toEqual({ 'If-Match': '"v3"' })
  })
  test('without a version held, it is read first', async () => {
    const { api, call } = setup(async () => answer(SUBTITLE, '"v4"'))
    await api.resetSiloSubtitleTiming('5', 'stored-11')
    expect(call.mock.calls[0][1]).toEqual({ raw: true })
    expect(call.mock.calls[1][1].headers).toEqual({ 'If-Match': '"v4"' })
  })
})

await run('siloSubtitleSync')
