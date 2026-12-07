// Self-check that Playback Info names a Silo title's file, not its stream address and token:
//   node --conditions=browser src/services/siloPlaybackInfoFile.check.mjs
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'
import { describe, expect, run, test } from '../../scripts/jestLike.mjs'

stubUnloadable()
const { createSiloPlayback } = await import('./siloPlayback.js')
const { siloItemMediaSources } = await import('./siloMediaSources.js')
const { buildPlaybackInfo } = await import('../utils/playbackInfo.js')

const version = {
  file_id: 5,
  file_name: 'Movie (2020).mkv',
  file_path: '/media/movies/Movie (2020)/Movie (2020).mkv',
  file_size: 2 * 1024 * 1024 * 1024,
  container: 'mkv',
  duration: 4964,
  video_tracks: [{ codec: 'h264', width: 1920, height: 1080 }],
  audio_tracks: [{ codec: 'ac3', channels: 6, language: 'eng' }],
}

const playbackFor = (delivery, extra = {}) => {
  const answers = {
    'GET /api/v2/playback/capabilities': { state: 'available', allowed: true, protocol_versions: [3], installation_id: 'inst', features: [] },
    'POST /api/v2/playback/start': {
      outcome: 'playable',
      session_id: 's1',
      playback_plan: { delivery, plan_id: 'p1', plan_attempt_key: 'k1', effective_media_file_id: 5, stream: { url: '/api/v2/stream/0b1c?st=secret-token' }, timeline: {} },
    },
  }
  return createSiloPlayback({
    call: async (path, options = {}) => answers[`${options.method || 'GET'} ${path}`],
    getBaseUrl: () => 'http://silo:8090',
    getUserId: () => 'p1',
    getAccessToken: () => 'tok',
    getDeviceInfo: () => ({ appVersion: '3.0.0' }),
    platform: 'webos',
    getItem: async () => ({ MediaSources: siloItemMediaSources({ versions: [{ ...version, ...extra }] }, 'movie-1') }),
    wait: async () => {},
  })
}

const fileRows = (mediaSource, playMethod) => {
  const file = buildPlaybackInfo({ session: { mediaSource }, playMethod }).find((section) => section.id === 'file')
  return Object.fromEntries(file.rows.map((row) => [row.label, row.value]))
}

describe('Playback Info on Silo', () => {
  test('the Name row is the file name and the player keeps the stream address', async () => {
    for (const [delivery, playMethod] of [['original_http', 'DirectPlay'], ['server_remux_hls', 'DirectStream'], ['server_transcode_hls', 'Transcode']]) {
      const { MediaSources: [source] } = await playbackFor(delivery).getPlaybackInfo('movie-1', {})
      expect(source.SiloStreamUrl.includes('/api/v2/stream/0b1c')).toBe(true)
      expect(source.Path).toBe(version.file_path)
      const rows = fileRows(source, playMethod)
      expect(rows.Name).toBe('Movie (2020).mkv')
      expect(rows.Container).toBe('MKV')
      expect(/stream\/|st=|tok/.test(JSON.stringify(rows))).toBe(false)
    }
  })

  test('without a file path the Name row falls back to the version name', async () => {
    const { MediaSources: [source] } = await playbackFor('original_http', { file_path: undefined }).getPlaybackInfo('movie-1', {})
    expect(fileRows(source, 'DirectPlay').Name).toBe('Movie (2020)')
  })
})

await run('siloPlaybackInfoFile')
