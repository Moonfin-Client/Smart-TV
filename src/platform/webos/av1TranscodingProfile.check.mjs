// webOS 5+ with native fMP4 HLS appends av1 to its HLS TranscodingProfile so Jellyfin, Emby
// and Silo can DirectStream (copy AV1 video + transcode unsupported audio) without picking AV1
// as an encode target when video has to be re-encoded.
//   node --conditions=browser src/platform/webos/av1TranscodingProfile.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})

const { clearCapabilitiesCache, getJellyfinDeviceProfile, getH264FallbackProfile } = await import('./deviceProfile.js')
const { preferMpegTsHlsForLive } = await import('../../utils/deviceProfileTuning.js')
const origNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')

const setupWebOS = ({ chromeVersion, nativeHls }) => {
  clearCapabilitiesCache()
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { userAgent: `Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/${chromeVersion}.0.0.0 Safari/537.36` },
  })
  globalThis.window = {
    webOS: {
      service: {
        request: (_uri, { onSuccess }) => onSuccess({ settings: { soundOutput: 'tv_speaker', soundOutputDigital: 'auto' } }),
      },
    },
  }
  globalThis.document = {
    createElement: () => ({
      canPlayType: (type) => (nativeHls && /mpegURL/i.test(type) ? 'maybe' : ''),
    }),
  }
}

try {
  // webOS 6 (Chrome 79, e.g. LG C1) with native HLS: fMP4 HLS profile has av1 after h264.
  setupWebOS({ chromeVersion: 79, nativeHls: true })
  const webos6 = await getJellyfinDeviceProfile()
  const hls6 = webos6.TranscodingProfiles.filter((p) => p.Type === 'Video' && p.Protocol === 'hls')
  assert.equal(hls6.length, 1, 'webOS 6 should keep a single primary fMP4 HLS profile')
  assert.equal(hls6[0].Container, 'mp4')
  const codecs6 = hls6[0].VideoCodec.split(',')
  assert.ok(codecs6.includes('h264') && codecs6.at(-1) === 'av1', `expected av1 last after h264, got ${hls6[0].VideoCodec}`)

  // H.264 fallback profile must not carry AV1.
  const fallback6 = await getH264FallbackProfile()
  assert.equal(fallback6.TranscodingProfiles.some((p) => (p.VideoCodec || '').includes('av1')), false)

  // Emby Live TV TS clone must strip av1 because MPEG-TS cannot carry AV1.
  const live6 = preferMpegTsHlsForLive(webos6)
  const liveHls6 = live6.TranscodingProfiles.filter((p) => p.Type === 'Video' && p.Protocol === 'hls')
  assert.equal(liveHls6[0].Container, 'ts')
  assert.equal(liveHls6[0].VideoCodec.includes('av1'), false)

  // webOS 5 (Chrome 68) with native HLS also includes trailing av1 in its fMP4 HLS profile.
  setupWebOS({ chromeVersion: 68, nativeHls: true })
  const webos5 = await getJellyfinDeviceProfile()
  const hls5 = webos5.TranscodingProfiles.filter((p) => p.Type === 'Video' && p.Protocol === 'hls')
  assert.equal(hls5.length, 1)
  assert.equal(hls5[0].Container, 'mp4')
  assert.equal(hls5[0].VideoCodec.split(',').at(-1), 'av1')

  // webOS 4 (Chrome 53) has no AV1 and uses TS HLS.
  setupWebOS({ chromeVersion: 53, nativeHls: true })
  const webos4 = await getJellyfinDeviceProfile()
  const hls4 = webos4.TranscodingProfiles.filter((p) => p.Type === 'Video' && p.Protocol === 'hls')
  assert.equal(hls4.length, 1)
  assert.equal(hls4[0].Container, 'ts')
  assert.equal(hls4[0].VideoCodec.includes('av1'), false)

  // webOS 6 without native HLS (emulator/browser) stays on h264 only.
  setupWebOS({ chromeVersion: 79, nativeHls: false })
  const noNativeHls = await getJellyfinDeviceProfile()
  const hlsNoNative = noNativeHls.TranscodingProfiles.filter((p) => p.Type === 'Video' && p.Protocol === 'hls')
  assert.equal(hlsNoNative.length, 1)
  assert.equal(hlsNoNative[0].VideoCodec, 'h264')

  console.log('av1TranscodingProfile ok')
} finally {
  clearCapabilitiesCache()
  delete globalThis.window
  delete globalThis.document
  if (origNavigator) Object.defineProperty(globalThis, 'navigator', origNavigator)
}
