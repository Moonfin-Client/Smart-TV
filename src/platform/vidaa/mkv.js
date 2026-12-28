import {dolbyVisionProfile} from '../../utils/videoRange.js';
import {isAssSubtitleCodec, isBurnInSubtitleCodec, isMatroskaContainer, isPgsSubtitleCodec} from '../../utils/subtitleCodecs.js';

export const getOptInMkvAudioCodecs = (preferences) => {
	if (preferences.passthroughEnabled === false) return [];
	return [
		...(preferences.vidaaTruehd === true ? ['truehd'] : []),
		...(preferences.vidaaDts === true ? ['dts', 'dca', 'dtshd', 'dts-hd'] : [])
	];
};

const eligibleMkv = ({source, caps, settings, playable, audioIndex, subtitleIndex, maxBitrate, profile}) => {
	if (!caps.mkv || !isMatroskaContainer(source.Container) ||
		source.LiveStreamId || source.IsRemote || !source.Id || (maxBitrate && source.Bitrate > maxBitrate)) return null;
	const streams = source.MediaStreams || [];
	const video = streams.find((s) => s.Type === 'Video');
	const tracks = streams.filter((s) => s.Type === 'Audio');
	const first = tracks[0];
	const index = audioIndex ?? source.DefaultAudioStreamIndex ?? first?.Index;
	const audio = tracks.find((track) => track.Index === index);
	if (!video || !audio || audio.IsExternal || !playable(audio) || audio.Channels > 8 ||
		(settings.maxAudioChannels > 0 && audio.Channels > settings.maxAudioChannels)) return null;
	const sub = streams.find((s) => s.Type === 'Subtitle' && s.Index === subtitleIndex);
	if (sub && (isBurnInSubtitleCodec(sub.Codec) || isPgsSubtitleCodec(sub.Codec) ||
		(isAssSubtitleCodec(sub.Codec) && settings.assDirectPlay === false) || sub.DeliveryMethod === 'Encode')) return null;
	const videoCodec = video.Codec?.toLowerCase();
	const audioCodec = audio.Codec?.toLowerCase();
	const supported = profile.DirectPlayProfiles?.some((p) => p.Type === 'Video' && isMatroskaContainer(p.Container) &&
		p.VideoCodec?.split(',').includes(videoCodec) && p.AudioCodec?.split(',').includes(audioCodec));
	if (!supported) return null;
	return {
		videoCodec, audioCodec, audio,
		dv: videoCodec === 'hevc' && [5, 7].includes(dolbyVisionProfile(video)),
		primary: audio === first && (tracks.find((track) => track.IsDefault) || first) === first
	};
};

const withDv = (profile) => ({
	...profile,
	CodecProfiles: (profile.CodecProfiles || []).map((p) => p.Codec !== 'hevc' ? p : {
		...p, Conditions: (p.Conditions || []).map((c) => c.Property === 'VideoRangeType'
			? {...c, Value: [...new Set(c.Value.split('|').concat('DOVI', 'DOVIWithEL', 'DOVIWithELHDR10Plus'))].join('|')} : c)
	})
});

export const directDvProfile = (options) => {
	if (!options.settings.vidaaDolbyVisionDirectPlay) return null;
	const file = eligibleMkv(options);
	return file?.dv && file.primary ? withDv(options.profile) : null;
};

// Keep the regular offer if Jellyfin cannot copy the selected track into MKV.
export const originalAudioRequest = (options, preferences) => {
	if (!options.caps.localPackage) return null;
	const codecs = getOptInMkvAudioCodecs(preferences);
	if (!codecs.length) return null;
	const file = eligibleMkv(options);
	if (!file || !['h264', 'hevc'].includes(file.videoCodec) || !codecs.includes(file.audioCodec)) return null;
	const {videoCodec, audioCodec, audio, dv} = file;
	const profile = dv ? withDv(options.profile) : options.profile;
	const codecProfiles = (profile.CodecProfiles || []).map((p) => ({
		...p, Conditions: p.Conditions?.filter((c) => c.Property !== 'IsSecondaryAudio')
	})).filter((p) => p.Conditions?.length);
	return {
		EnableDirectPlay: false, EnableDirectStream: true, EnableTranscoding: false,
		AllowVideoStreamCopy: true, AllowAudioStreamCopy: true,
		MediaSourceId: options.source.Id, AudioStreamIndex: audio.Index,
		DeviceProfile: {...profile, CodecProfiles: codecProfiles, TranscodingProfiles: [{
			Container: 'mkv', Type: 'Video', Protocol: 'http', Context: 'Streaming',
			VideoCodec: videoCodec, AudioCodec: audioCodec, MaxAudioChannels: String(options.settings.maxAudioChannels || 8)
		}]}
	};
};

const withoutFragment = (url) => (url || '').split('#')[0];

export const isProgressiveMkv = (url, source) => {
	const [path, query] = withoutFragment(url).split(/\?(.+)/);
	if (!query || !/\/videos\/[^/]+\/stream(?:\.mkv)?$/i.test(path)) return false;
	const params = new URLSearchParams(query.toLowerCase());
	if (['true', '1'].includes(params.get('static')) || params.get('livestreamid') || source?.LiveStreamId) return false;
	const protocol = params.get('transcodingprotocol') || source?.TranscodingSubProtocol?.toLowerCase();
	if (protocol && protocol !== 'http') return false;
	// With conversion disabled, Jellyfin may inherit the input container.
	const output = params.get('container') || source?.TranscodingContainer;
	return /\.mkv$/i.test(path) || isMatroskaContainer(output || (protocol === 'http' && source?.Container));
};

// Jellyfin may name a copy-capable codec instead of requesting copy explicitly.
export const originalAudioSource = (response, request) => {
	const source = response?.MediaSources?.find((item) => item.Id === request.MediaSourceId);
	const url = source?.TranscodingUrl || source?.DirectStreamUrl;
	if (response?.ErrorCode || !isProgressiveMkv(url, source)) return null;
	const params = new URLSearchParams(withoutFragment(url).split('?')[1].toLowerCase());
	const reasons = (params.get('transcodereasons') || '').split(',').filter(Boolean);
	const target = request.DeviceProfile.TranscodingProfiles[0];
	if (reasons.some((reason) => !['directplayerror', 'containernotsupported', 'secondaryaudionotsupported'].includes(reason)) ||
		params.get('allowaudiostreamcopy') === 'false' || params.get('allowvideostreamcopy') === 'false' ||
		(params.get('subtitlemethod') === 'encode' && Number(params.get('subtitlestreamindex') ?? -1) >= 0) ||
		params.get('audiostreamindex') !== String(request.AudioStreamIndex) ||
		![target.AudioCodec, 'copy'].includes(params.get('audiocodec')) ||
		![target.VideoCodec, 'copy'].includes(params.get('videocodec'))) return null;
	const directStreamUrl = url.replace(/([?&](?:VideoCodec|AudioCodec)=)[^&]*/gi, '$1copy');
	return {...source, DirectStreamUrl: directStreamUrl, TranscodingUrl: null};
};

// Keep the encoded token, base path and negotiated tracks as sent by Jellyfin.
export const mkvAt = (url, ticks, sessionId) => {
	const [path, query = ''] = withoutFragment(url).split(/\?(.+)/);
	const params = query.split('&').filter((p) => p && !/^starttimeticks=/i.test(p) &&
		!(sessionId && /^playsessionid=/i.test(p)));
	if (sessionId) params.unshift('PlaySessionId=' + encodeURIComponent(sessionId));
	if (Number.isFinite(ticks) && ticks > 0) params.unshift('StartTimeTicks=' + Math.floor(ticks));
	return params.length ? path + '?' + params.join('&') : path;
};

export const deliveredAudioIndex = (url, streams) => {
	const match = /[?&]AudioStreamIndex=(\d+)(?:&|$)/i.exec(withoutFragment(url));
	if (!match) return null;
	const index = Number(match[1]);
	return streams.some((s) => s.index === index) ? index : null;
};

// This identifies a server encoding job. A fresh job avoids reusing the old slice.
export const newMkvSessionId = () => {
	const bytes = new Uint8Array(16);
	try {
		globalThis.crypto.getRandomValues(bytes);
	} catch {
		for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
	}
	return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
};
