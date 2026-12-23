import {dolbyVisionProfile} from '../../utils/videoRange.js';
import {isAssSubtitleCodec, isBurnInSubtitleCodec, isMatroskaContainer, isPgsSubtitleCodec} from '../../utils/subtitleCodecs.js';

// Extend the video range only for an explicitly eligible original file.
export const directDvProfile = ({source, caps, settings, playable, audioIndex, subtitleIndex, maxBitrate, profile}) => {
	if (!settings.vidaaDolbyVisionDirectPlay || !caps.mkv || !isMatroskaContainer(source.Container) ||
		source.LiveStreamId || source.IsRemote || !source.Id || (maxBitrate && source.Bitrate > maxBitrate)) return null;
	const streams = source.MediaStreams || [];
	const video = streams.find((s) => s.Type === 'Video');
	if (video?.Codec?.toLowerCase() !== 'hevc' || ![5, 7].includes(dolbyVisionProfile(video))) return null;
	const audio = streams.filter((s) => s.Type === 'Audio');
	const first = audio[0];
	if (!first || first.IsExternal || !playable(first) || first.Channels > 8 ||
		(audio.find((s) => s.IsDefault) || first) !== first ||
		(audioIndex ?? source.DefaultAudioStreamIndex ?? first.Index) !== first.Index ||
		(settings.maxAudioChannels > 0 && first.Channels > settings.maxAudioChannels)) return null;
	const sub = streams.find((s) => s.Type === 'Subtitle' && s.Index === subtitleIndex);
	if (sub && (isBurnInSubtitleCodec(sub.Codec) || isPgsSubtitleCodec(sub.Codec) ||
		(isAssSubtitleCodec(sub.Codec) && settings.assDirectPlay === false) || sub.DeliveryMethod === 'Encode')) return null;
	const supported = profile.DirectPlayProfiles?.some((p) => p.Type === 'Video' && isMatroskaContainer(p.Container) &&
		p.VideoCodec?.split(',').includes('hevc') && p.AudioCodec?.split(',').includes(first.Codec?.toLowerCase()));
	if (!supported) return null;
	return {...profile, CodecProfiles: (profile.CodecProfiles || []).map((p) => p.Codec !== 'hevc' ? p : {
		...p, Conditions: (p.Conditions || []).map((c) => c.Property === 'VideoRangeType'
			? {...c, Value: [...new Set(c.Value.split('|').concat('DOVI', 'DOVIWithEL', 'DOVIWithELHDR10Plus'))].join('|')} : c)
	})};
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
