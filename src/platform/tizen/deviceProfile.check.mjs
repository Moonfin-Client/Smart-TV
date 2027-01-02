// Self-check for the Tizen device profile: node --conditions=browser src/platform/tizen/deviceProfile.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
	resolve(spec, ctx, next) {
		if (spec.startsWith('.') && !/\.(m?js|json)$/.test(spec)) spec += '.js'
		return next(spec, ctx)
	}
})

const env = ({ tizenVersion, model = 'LS43BM702UEXXD' }) => {
	globalThis.tizen = {
		systeminfo: {
			getCapability: (key) => (key === 'http://tizen.org/feature/platform.version' ? String(tizenVersion) : null)
		}
	}
	globalThis.webapis = {
		productinfo: {
			getRealModel: () => model,
			getModel: () => model,
			getFirmware: () => '',
			getDuid: () => 'duid',
			is8KPanelSupported: () => false,
			isUdPanelSupported: () => true
		},
		avinfo: {
			isHdrTvSupport: () => true,
			isDolbyVisionSupport: () => false
		},
		systeminfo: {
			isSupportedAudioCodec: () => true
		}
	}
}

const { clearCapabilitiesCache, getDeviceCapabilities, getJellyfinDeviceProfile } = await import('./deviceProfile.js')
const transcodedCodecs = (profile) => profile.TranscodingProfiles.map((entry) => entry.VideoCodec)

// Tizen 6 before 6.5 (the M7 smart monitors report 6.0): AV1 still direct plays, but an AV1
// transcode must not be copied into fMP4 HLS, since AVPlay rejects that stream. The TS profile
// has the server encode it instead.
env({ tizenVersion: 6 })
clearCapabilitiesCache()
assert.equal((await getDeviceCapabilities()).av1, true)
let profile = await getJellyfinDeviceProfile()
assert.ok(profile.DirectPlayProfiles.some((entry) => entry.VideoCodec?.split(',').includes('av1')))
assert.ok(!profile.TranscodingProfiles.some((entry) => entry.Container === 'mp4'))
assert.ok(transcodedCodecs(profile).includes('hevc,h264'))

// Tizen 6.5 and later keep the AV1 fMP4 HLS profile so an audio-only remux can copy the video.
env({ tizenVersion: 6.5, model: 'QN55S95BAFXZA' })
clearCapabilitiesCache()
assert.equal((await getDeviceCapabilities()).av1, true)
profile = await getJellyfinDeviceProfile()
assert.ok(profile.TranscodingProfiles.some((entry) => entry.Container === 'mp4' && entry.VideoCodec === 'av1'))
