import {transcodesAudioCodec} from '../../utils/deviceProfileTuning.js';
import {
	deliveredAudioIndex, directDvProfile, isProgressiveMkv, mkvAt, newMkvSessionId,
	originalAudioRequest, originalAudioSource
} from './mkv.js';

// These are per-container opt-ins for the packaged player. Never advertise
// them as device capabilities, even if a different installation shares settings.
const audioPreferences = (settings, caps, preferences) => {
	const allowed = caps.localPackage && preferences.passthroughEnabled && !settings.downmixToStereo;
	return {
		vidaaTruehd: !!allowed && settings.vidaaTruehd === true && !transcodesAudioCodec(settings, 'truehd'),
		vidaaDts: !!allowed && settings.vidaaDts === true && !transcodesAudioCodec(settings, 'dts')
	};
};

// A failed optimization leaves Jellyfin's original offer intact. Both probes
// are restricted to the same source, bitrate, playback position and tracks.
const negotiate = async (options, request) => {
	const {source, maxBitrate, startTicks, subtitleIndex, audioIndex, preferences} = options;
	const common = {
		MediaSourceId: source.Id, MaxStreamingBitrate: maxBitrate,
		StartTimeTicks: startTicks, SubtitleStreamIndex: subtitleIndex ?? -1
	};
	const profile = options.enableDirectPlay && directDvProfile(options);
	if (profile) {
		try {
			const response = await request({
				...common, DeviceProfile: profile, EnableDirectPlay: true, EnableDirectStream: false,
				EnableTranscoding: false, AudioStreamIndex: audioIndex ?? source.DefaultAudioStreamIndex
			});
			const file = response.MediaSources?.find((s) => s.Id === source.Id && s.SupportsDirectPlay);
			if (file && !response.ErrorCode) return {
				mediaSource: {...file, RunTimeTicks: file.RunTimeTicks || source.RunTimeTicks},
				playbackInfo: response, playMethod: 'DirectPlay', originalMkv: true
			};
		} catch {
			console.warn('[vidaa] Dolby Vision original unavailable');
		}
	}
	if (!options.enableDirectStream || options.playMethod === 'DirectPlay') return null;
	const copyRequest = originalAudioRequest(options, preferences);
	if (!copyRequest) return null;
	try {
		const response = await request({...common, ...copyRequest});
		const copy = originalAudioSource(response, copyRequest);
		if (copy) return {
			mediaSource: {...copy, RunTimeTicks: copy.RunTimeTicks || source.RunTimeTicks,
				DefaultSubtitleStreamIndex: source.DefaultSubtitleStreamIndex},
			playbackInfo: response, playMethod: 'DirectStream',
			audioIndex: copyRequest.AudioStreamIndex, audioRemux: true
		};
	} catch {
		console.warn('[vidaa] MKV audio copy unavailable');
	}
	return null;
};

// A progressive MKV starts its own timeline at zero. Seeking opens a new
// encoding job at the requested position, preserving the negotiated tracks.
const reopen = (info, positionTicks) => {
	const playSessionId = newMkvSessionId();
	const source = info.mediaSource;
	const field = info.playMethod === 'DirectStream' && source.DirectStreamUrl ? 'DirectStreamUrl' : 'TranscodingUrl';
	const mediaSource = {...source, [field]: mkvAt(source[field] || info.url, positionTicks, playSessionId)};
	return {url: mkvAt(info.url, positionTicks, playSessionId), mediaSource, playSessionId, startPositionTicks: positionTicks};
};

const prepareStream = ({url, source, caps, playMethod, playSessionId, previousId, startTicks, audioStreams, originalMkv}) => {
	const direct = playMethod === 'DirectPlay';
	const serverSelectsAudio = !direct || !caps.canSwitchAudio;
	const progressive = !direct && isProgressiveMkv(url, source);
	const id = progressive && (!playSessionId || playSessionId === previousId) ? newMkvSessionId() : playSessionId;
	// Without audioTracks a static file plays its own default track,
	// regardless of Jellyfin's preferred language.
	const fileDefault = audioStreams.find((track) => track.isDefault) || audioStreams[0];
	return {
		url: progressive ? mkvAt(url, startTicks, id) : url,
		playSessionId: id,
		audioIndex: direct ? (serverSelectsAudio ? fileDefault?.index : null) : deliveredAudioIndex(url, audioStreams),
		serverSelectsAudio,
		reopen: progressive ? reopen : null,
		containerMime: progressive || caps.localPackage || originalMkv,
		retryWithRemux: !!(originalMkv && caps.localPackage)
	};
};

export const jellyfinPlayback = {audioPreferences, negotiate, prepareStream};
