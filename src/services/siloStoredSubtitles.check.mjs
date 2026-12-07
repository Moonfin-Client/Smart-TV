// Self-check that subtitles Silo keeps beside a file (its subtitle search downloaded them) are listed, numbered after
// the file's own, and can be named to Silo at a start and while playing:
//   node --conditions=browser src/services/siloStoredSubtitles.check.mjs
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'
import { describe, expect, jest, run, test } from '../../scripts/jestLike.mjs'

stubUnloadable()
const { createSiloPlayback, siloSubtitleCombinedIndex } = await import('./siloPlayback.js')
const { siloItemMediaSources, siloNextStreamIndex } = await import('./siloMediaSources.js')
const { createSiloItems } = await import('./siloItems.js')
const { createSiloRemoteSubtitles } = await import('./siloRemoteSubtitles.js')

const ITEM = 'movie-1'
const version = () => ({
  file_id: 5,
  container: 'mkv',
  duration: 4964,
  video_tracks: [{ codec: 'h264', width: 1920, height: 1080 }],
  audio_tracks: [{ codec: 'aac', channels: 2, language: 'eng' }],
  subtitle_tracks: [
    { codec: 'subrip', language: 'en', index: 2 },
    { codec: 'subrip', language: 'fr', external: true },
  ],
})
const stored = [
  { id: 11, format: 'srt', language: 'en', release_name: 'Rel', provider: 'opensubtitles', hearing_impaired: true },
  { id: 12, format: 'srt', language: 'de' },
]
// A test can have Silo burn the downloaded ones in.
let delivery = 'sidecar'
const inventory = (n) => stored.slice(0, n).map((s, i) => ({
  source: 'downloaded', combined_index: 2 + i, codec: 'srt', language: s.language, delivery, sync_key: `stored-${s.id}`,
  ...(delivery === 'sidecar' ? { url: `/stream/s/subtitles/${2 + i}.vtt` } : null),
}))
const plan = (n, subtitle) => ({
  plan_id: 'p', plan_attempt_key: 'k', session_id: 's', delivery: 'original_http', effective_media_file_id: 5,
  stream: { url: '/stream/s', protocol: 'http_progressive' },
  selected_tracks: { audio: { id: 'file:5:audio:0', index: 0 }, ...(subtitle ? { subtitle } : null) },
  subtitle: { inventory: inventory(n), ...(subtitle ? { mode: 'sidecar', track_id: subtitle.id } : { mode: 'off' }) },
})

const items = (answer) => {
  const call = jest.fn(async (path) => {
    if (path.startsWith('/api/v2/subtitles/')) return answer()
    return { content_id: ITEM, type: 'movie', title: 'T', versions: [version()] }
  })
  const images = { register: () => null, tagFor: () => null }
  return { call, api: createSiloItems({ call, images, getUserId: () => 'p', getConfiguration: async () => ({}), mediaSources: siloItemMediaSources }) }
}
const subtitlesOf = (item) => item.MediaSources[0].MediaStreams.filter((s) => s.Type === 'Subtitle')
const storedReads = (call) => call.mock.calls.filter(([path]) => path === '/api/v2/subtitles/5').length

describe('listing', () => {
  test('a detail read lists them after the file\'s own', async () => {
    const { api, call } = items(() => ({ subtitles: stored }))
    const subs = subtitlesOf(await api.getItemForDetail(ITEM))
    expect(subs.map((s) => s.Index)).toEqual([2, 3, 4, 5])
    expect(subs[2].Title).toBe('Rel (opensubtitles)')
    expect(subs[2].IsHearingImpaired).toBe(true)
    await api.getItemMediaInfo(ITEM, { subtitles: true })
    expect(storedReads(call)).toBe(1)
    api.forget()
    await api.getItemMediaInfo(ITEM, { subtitles: true })
    expect(storedReads(call)).toBe(2)
  })
  test('other reads leave them out, and a failed read leaves the item whole', async () => {
    const { api, call } = items(() => { throw new Error('down') })
    expect(subtitlesOf(await api.getItem(ITEM)).length).toBe(2)
    expect(subtitlesOf(await api.getItemMediaInfo(ITEM)).length).toBe(2)
    expect(storedReads(call)).toBe(0)
    expect(subtitlesOf(await api.getItemForDetail(ITEM)).length).toBe(2)
  })
  test('they move neither the numbering nor Silo\'s order of the file\'s own', () => {
    const [source] = siloItemMediaSources({ versions: [{ ...version(), _siloStoredSubtitles: stored }] }, ITEM)
    expect(siloNextStreamIndex(source)).toBe(4)
    expect(siloSubtitleCombinedIndex(source, 3)).toBe(0)
    expect(siloSubtitleCombinedIndex(source, 2)).toBe(1)
    // No series preference is written for one.
    expect(siloSubtitleCombinedIndex(source, 4)).toBe(null)
  })
})

describe('playing', () => {
  const setup = (list, startInventory = 0, listed = []) => {
    const sent = []
    const call = async (path, { body } = {}) => {
      if (path.endsWith('/capabilities')) return { state: 'available', allowed: true, protocol_versions: [3], installation_id: 'i', features: [] }
      sent.push(body)
      if (path.endsWith('/start')) return { outcome: 'playable', session_id: 's', playback_plan: plan(startInventory) }
      return { outcome: 'playable', playback_plan: plan(list.length, body.selected_tracks.subtitle) }
    }
    const item = { Id: ITEM, MediaSources: siloItemMediaSources({ versions: [{ ...version(), _siloStoredSubtitles: listed }] }, ITEM) }
    const getStoredSubtitles = jest.fn(async () => list)
    const silo = createSiloPlayback({
      call, getBaseUrl: () => 'http://silo', getUserId: () => 'p', getAccessToken: () => 't', getDeviceInfo: () => ({ appVersion: '1' }),
      platform: 'webos', getItem: async () => item, getStoredSubtitles,
    })
    return { silo, sent, getStoredSubtitles, ask: (body) => silo.getPlaybackInfo(ITEM, { MediaSourceId: '5', ...body }, item) }
  }
  test('a start names one', async () => {
    const { ask, sent } = setup(stored)
    await ask({ SubtitleStreamIndex: 5 })
    expect(sent[0].subtitle_track_index).toBe(3)
  })
  test('a start without one asks for no list', async () => {
    const { ask, sent, getStoredSubtitles } = setup(stored)
    await ask({ SubtitleStreamIndex: 2 })
    expect(sent[0].subtitle_track_index).toBe(1)
    expect(getStoredSubtitles.mock.calls.length).toBe(0)
  })
  test('a track change names one downloaded since the plan, which then serves it', async () => {
    const { ask, sent } = setup(stored, 1)
    await ask({})
    const info = await ask({ SubtitleStreamIndex: 5 })
    expect(sent[1].operation).toBe('track_change')
    expect(sent[1].selected_tracks.subtitle).toEqual({ id: 'file:5:subtitle:3', index: 3 })
    const stream = info.MediaSources[0].MediaStreams.find((s) => s.Index === 5)
    expect(stream.DeliveryMethod).toBe('External')
    expect(info.MediaSources[0].DefaultSubtitleStreamIndex).toBe(5)
  })
  test('an index nothing lists keeps the plan\'s subtitle', async () => {
    const { ask, sent } = setup(stored.slice(0, 1))
    await ask({})
    await ask({ SubtitleStreamIndex: 9 })
    expect(sent[1].selected_tracks.subtitle).toBe(undefined)
  })
  test('one Silo syncs to the audio keeps its key, served as a sidecar or burned in', async () => {
    const keys = (info) => subtitlesOf(info).map((s) => s.SiloSyncKey || null)
    expect(keys(await setup(stored, 2).ask({}))).toEqual([null, null, 'stored-11', 'stored-12'])
    delivery = 'burn_in'
    try {
      expect(keys(await setup(stored, 2).ask({}))).toEqual([null, null, 'stored-11', 'stored-12'])
    } finally {
      delivery = 'sidecar'
    }
  })
  test('the plan\'s inventory replaces the listed ones', async () => {
    const { ask } = setup(stored, 1, stored)
    const info = await ask({})
    expect(subtitlesOf(info).map((s) => s.Index)).toEqual([2, 3, 4])
  })
})

describe('searching', () => {
  test('names the version shown', async () => {
    const asked = []
    const api = createSiloRemoteSubtitles({
      call: async (path, { body }) => { asked.push(body.media_file_id); return { results: [] } },
      fileOf: async (itemId, mediaSourceId) => mediaSourceId || 'default',
      forget: () => {},
    })
    await api.searchRemoteSubtitles(ITEM, 'eng', null, '7')
    await api.searchRemoteSubtitles(ITEM, 'eng')
    expect(asked).toEqual(['7', 'default'])
  })
})

await run('siloStoredSubtitles')
