// Self-check that a remux gives every embedded text track Silo serves as a sidecar its address, as a direct play does:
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
  ],
}
const inventory = [0, 1].map((i) => ({
  source: 'embedded', combined_index: i, delivery: 'sidecar', url: `/api/v2/stream/s/subtitles/${i}.vtt`,
}))

const playbackFor = (delivery) => createSiloPlayback({
  call: async (path) => {
    if (path.endsWith('/capabilities')) return { state: 'available', allowed: true, protocol_versions: [3], installation_id: 'i', features: [] }
    return {
      outcome: 'playable',
      session_id: 's',
      playback_plan: {
        plan_id: 'p', plan_attempt_key: 'k', session_id: 's', delivery, effective_media_file_id: 5,
        stream: { url: '/stream/s', protocol: 'http_progressive' },
        selected_tracks: { audio: { id: 'file:5:audio:0', index: 0 } },
        subtitle: { inventory, mode: 'off' },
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
  test('every embedded track keeps its address', async () => {
    for (const delivery of ['server_remux_progressive', 'original_http']) {
      const { MediaSources: [source] } = await playbackFor(delivery).getPlaybackInfo('movie-1', {})
      const subs = source.MediaStreams.filter((s) => s.Type === 'Subtitle')
      expect(subs.map((s) => s.DeliveryMethod)).toEqual(['External', 'External'])
      expect(subs.every((s) => s.DeliveryUrl.startsWith('http://silo/api/v2/stream/s/subtitles/'))).toBe(true)
    }
  })
})

describe('fonts of an embedded ASS track', () => {
  test('the bundle keeps its query and gets the token', async () => {
    inventory[0].font_bundle_url = '/api/v2/stream/s/subtitles/0/fonts?file_id=5'
    const { MediaSources: [source] } = await playbackFor('original_http').getPlaybackInfo('movie-1', {})
    const subs = source.MediaStreams.filter((s) => s.Type === 'Subtitle')
    expect(subs.map((s) => s.SiloFontBundleUrl)).toEqual(['http://silo/api/v2/stream/s/subtitles/0/fonts?file_id=5&token=t', undefined])
  })
})

await run('siloRemuxSubtitles')
