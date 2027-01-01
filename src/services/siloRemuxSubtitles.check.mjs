// Self-check that a remux gives every embedded track Silo serves as a sidecar its address, as a direct play does, that
// a PGS track is burned in only when it isn't drawn here, and that a jump right after a subtitle change is kept:
//   node --conditions=browser src/services/siloRemuxSubtitles.check.mjs
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'
import { describe, expect, run, test } from '../../scripts/jestLike.mjs'

stubUnloadable()
const { createSiloPlayback } = await import('./siloPlayback.js')
const { siloItemMediaSources } = await import('./siloMediaSources.js')

const version = {
  file_id: 5,
  container: 'mkv',
  duration: 4964,
  video_tracks: [{ codec: 'h264', width: 1920, height: 1080 }],
  audio_tracks: [{ codec: 'dts', channels: 6, language: 'eng' }],
  subtitle_tracks: [
    { codec: 'subrip', language: 'en', index: 2 },
    { codec: 'subrip', language: 'fr', index: 3 },
    { codec: 'hdmv_pgs_subtitle', language: 'en', index: 4 },
  ],
}
const inventory = ['vtt', 'vtt', 'sup'].map((ext, i) => ({
  source: 'embedded', combined_index: i, delivery: 'sidecar', url: `/api/v2/stream/s/subtitles/${i}.${ext}`,
}))

let started
let replans
const playbackFor = (delivery, subtitle = { mode: 'off' }, answer = () => null) => createSiloPlayback({
  call: async (path, { body } = {}) => {
    if (path.endsWith('/capabilities')) return { state: 'available', allowed: true, protocol_versions: [3], installation_id: 'i', features: [] }
    if (path.endsWith('/start')) {
      started = body
      replans = []
    }
    if (path.endsWith('/replan')) replans.push(body)
    return {
      outcome: 'playable',
      session_id: 's',
      playback_plan: {
        plan_id: 'p', plan_attempt_key: 'k', session_id: 's', delivery, effective_media_file_id: 5,
        stream: { url: '/stream/s', protocol: 'http_progressive' },
        selected_tracks: { audio: { id: 'file:5:audio:0', index: 0 } },
        subtitle: { inventory, ...subtitle },
        ...(path.endsWith('/replan') ? {
          selected_tracks: body.selected_tracks, subtitle: { inventory, mode: 'render', track_id: 'file:5:subtitle:2' }, ...answer(body),
        } : null),
      },
    }
  },
  getBaseUrl: () => 'http://silo',
  getUserId: () => 'p',
  getAccessToken: () => 't',
  getDeviceInfo: () => ({ appVersion: '1' }),
  platform: 'tizen',
  getItem: async () => ({ MediaSources: siloItemMediaSources({ versions: [version] }, 'movie-1') }),
})

describe('subtitles during a remux', () => {
  const subtitles = async (playback) => (await playback.getPlaybackInfo('movie-1', {})).MediaSources[0].MediaStreams.filter((s) => s.Type === 'Subtitle')

  test('every embedded track keeps its address', async () => {
    for (const delivery of ['server_remux_progressive', 'original_http']) {
      const subs = await subtitles(playbackFor(delivery))
      // On the original file Tizen's player gets the first try at a PGS track.
      expect(subs.map((s) => s.DeliveryMethod)).toEqual(['External', 'External', delivery === 'original_http' ? undefined : 'External'])
      expect(subs.every((s) => s.DeliveryUrl.startsWith('http://silo/api/v2/stream/s/subtitles/'))).toBe(true)
    }
  })

  test('a PGS track Silo burns in is not drawn a second time', async () => {
    const [, , pgs] = await subtitles(playbackFor('server_transcode_hls', { mode: 'burn_in', track_id: 'file:5:subtitle:2' }))
    expect([pgs.DeliveryMethod, pgs.DeliveryUrl]).toEqual(['Encode', undefined])
  })

  test('Silo hears that PGS is drawn here, unless the profile leaves it out', async () => {
    const claims = async (SubtitleProfiles) => {
      await playbackFor('original_http').getPlaybackInfo('movie-1', { DeviceProfile: { SubtitleProfiles } })
      const { original_http: original, progressive, hls } = started.client_playback_context.deliveries
      return [original, progressive, hls].map((d) => d.subtitles.embedded_bitmap)
    }
    expect(await claims([{ Format: 'pgssub', Method: 'External' }])).toEqual([true, true, true])
    expect(await claims([{ Format: 'pgssub', Method: 'Encode' }, { Format: 'srt', Method: 'External' }])).toEqual([false, false, false])
  })

  // A copy grows as Silo makes it. Silo keeps it on a subtitle change and starts another one on a reanchor.
  const jumpWithSubtitle = async (answer) => {
    const playback = playbackFor('server_remux_hls', undefined, answer)
    const { MediaSources: [source] } = await playback.getPlaybackInfo('movie-1', {})
    const pgs = source.MediaStreams.filter((s) => s.Type === 'Subtitle')[2].Index
    const jumped = await playback.getPlaybackInfo('movie-1', { MediaSourceId: source.Id, SubtitleStreamIndex: pgs, StartTimeTicks: 36000000000 })
    return { source: jumped.MediaSources[0], pgs }
  }
  const copyAt = (url, seconds, anywhere = false) => ({
    stream: { url, protocol: 'hls' }, timeline: { can_seek_anywhere: anywhere, timeline_offset_seconds: seconds },
  })

  test('a jump that comes with a new subtitle gets a stream at the new place', async () => {
    const { source, pgs } = await jumpWithSubtitle((body) => (body.operation === 'seek_reanchor' ? copyAt('/stream/s?2', 3598) : copyAt('/stream/s', 0)))
    expect(replans.map((r) => [r.operation, r.position_seconds, r.selected_tracks.subtitle?.index])).toEqual([['track_change', 3600, 2], ['seek_reanchor', 3600, 2]])
    expect([source.SiloTimelineOffsetTicks, source.DefaultSubtitleStreamIndex]).toEqual([35980000000, pgs])
  })

  test('a new stream, or one that can be seeked freely, is not asked for twice', async () => {
    for (const answer of [copyAt('/stream/s?2', 3598), copyAt('/stream/s', 0, true)]) {
      await jumpWithSubtitle(() => answer)
      expect(replans.map((r) => r.operation)).toEqual(['track_change'])
    }
  })

  test('a subtitle Silo leaves out of its answer does not ask forever', async () => {
    await jumpWithSubtitle(() => ({ ...copyAt('/stream/s', 0), selected_tracks: {}, subtitle: { inventory, mode: 'off' } }))
    expect(replans.map((r) => r.operation)).toEqual(['track_change', 'seek_reanchor'])
  })
})

describe('fonts of an embedded ASS track', () => {
  test('the bundle keeps its query and gets the token', async () => {
    inventory[0].font_bundle_url = '/api/v2/stream/s/subtitles/0/fonts?file_id=5'
    const { MediaSources: [source] } = await playbackFor('original_http').getPlaybackInfo('movie-1', {})
    const subs = source.MediaStreams.filter((s) => s.Type === 'Subtitle')
    expect(subs.map((s) => s.SiloFontBundleUrl)).toEqual(['http://silo/api/v2/stream/s/subtitles/0/fonts?file_id=5&token=t', undefined, undefined])
  })
})

await run('siloRemuxSubtitles')
