// Playback in the VIDAA browser.
//
// The browser plays through a plain HTML5 video element backed by the TV's
// hardware pipeline, so the element, its cleanup and the visibility handling
// are the webOS ones. What differs is which files it takes as they are: MKV
// goes to the TV's media engine, and anything else the profile can't take is
// remuxed by the server to fMP4 HLS for hls.js.
import {videoRangeTypeOf} from '@moonfin/app/src/utils/videoRange';
import {isMatroskaContainer} from '@moonfin/app/src/utils/subtitleCodecs';
import {getSharedVideoElement as sharedVideoElement} from '@moonfin/platform-webos/video';
import {DEFAULT_PASSTHROUGH_SETTINGS, MAX_BITRATE} from './deviceProfile';
import {getOptInMkvAudioCodecs} from './mkv';

export {jellyfinPlayback} from './playback.js';
export {
	getMimeType,
	canRenderEmbeddedPgsInBand,
	cleanupVideoElement,
	waitForDecoderRelease,
	setupVisibilityHandler
} from '@moonfin/platform-webos/video';

export const getSharedVideoElement = () => {
	const video = sharedVideoElement();
	video.disableRemotePlayback = true;
	return video;
};

export const registerAppStateObserver = (onForeground, onBackground) => {
	const onVisibility = () => (document.hidden ? onBackground?.() : onForeground?.());
	document.addEventListener('visibilitychange', onVisibility);
	return () => document.removeEventListener('visibilitychange', onVisibility);
};

// The playback service hands the passthrough switches over as they are, not
// under passthroughSettings the way the device profile gets them.
const resolvePassthroughSettings = (options = {}) => ({
	...DEFAULT_PASSTHROUGH_SETTINGS,
	...(options || {})
});

// The codecs the TV plays, less the ones the viewer switched off under passthrough.
const getSupportedAudioCodecs = (capabilities, passthroughOptions = {}) => {
	const passthrough = resolvePassthroughSettings(passthroughOptions);
	const allowed = passthrough.passthroughEnabled;
	const codecs = ['aac', 'mp3', 'mp2', 'flac', 'opus', 'vorbis', 'pcm_s16le', 'pcm_s24le'];
	if (capabilities.ac3 && passthrough.ac3Passthrough) codecs.push('ac3');
	if (capabilities.eac3 && passthrough.eac3Passthrough) codecs.push('eac3', 'ec3');
	if (capabilities.dts && allowed && passthrough.dtsPassthrough) codecs.push('dts', 'dca');
	if (capabilities.truehd && allowed && passthrough.truehdPassthrough) codecs.push('truehd', 'mlp');
	return codecs;
};

export const isAudioStreamPlayable = (stream, capabilities, passthroughOptions = {}) => {
	if (!stream) return false;
	const codec = (stream.Codec || '').toLowerCase();
	return !codec || getSupportedAudioCodecs(capabilities, passthroughOptions).includes(codec);
};

export const isVideoAudioPlayable = (stream, capabilities, passthroughOptions = {}, container) =>
	isAudioStreamPlayable(stream, capabilities, passthroughOptions) ||
	(capabilities.localPackage === true && isMatroskaContainer(container) &&
		getOptInMkvAudioCodecs(passthroughOptions).includes(stream?.Codec?.toLowerCase()));

const VIDEO_CONTAINERS = ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'matroska'];
const AUDIO_CONTAINERS = ['mp3', 'aac', 'm4a', 'm4b', 'flac', 'ogg', 'oga', 'opus', 'wav', 'webma'];

// Dolby Vision without the browser's word for it plays as its HDR10 base layer.
// Profile 7 (DOVIWithEL) always does: the TV plays single layer Dolby Vision only.
const rangeOk = (videoStream, capabilities) => {
	const rangeType = (videoRangeTypeOf(videoStream) || '').toUpperCase();
	if (!rangeType || rangeType === 'SDR') return true;
	if (rangeType === 'DOVIWITHEL' || rangeType === 'DOVIINVALID') return capabilities.hdr10;
	if (rangeType.startsWith('DOVIWITH')) {
		if (rangeType.includes('HDR10')) return capabilities.hdr10;
		if (rangeType.includes('HLG')) return capabilities.hlg;
		return rangeType.includes('SDR');
	}
	if (rangeType.includes('DOVI') || rangeType.includes('DOLBY') || rangeType === 'DV') return !!capabilities.dolbyVision;
	if (rangeType.includes('HLG')) return capabilities.hlg || capabilities.hdr10;
	if (rangeType.includes('HDR')) return capabilities.hdr10;
	return true;
};

export const getPlayMethod = (mediaSource, capabilities, options = {}, passthroughOptions = {}) => {
	if (!mediaSource) return 'Transcode';

	const container = (mediaSource.Container || '').toLowerCase();
	const containerParts = container.split(',').map((part) => part.trim());
	const streams = mediaSource.MediaStreams || [];
	const videoStream = streams.find((stream) => stream.Type === 'Video');
	const audioStreams = streams.filter((stream) => stream.Type === 'Audio');

	const audioOk = audioStreams.length === 0 || audioStreams.some((stream) => videoStream
		? isVideoAudioPlayable(stream, capabilities, passthroughOptions, container)
		: isAudioStreamPlayable(stream, capabilities, passthroughOptions));

	if (!videoStream) {
		const audioContainerOk = !container || containerParts.some((part) => AUDIO_CONTAINERS.includes(part));
		if (mediaSource.SupportsDirectPlay && audioOk && audioContainerOk) return 'DirectPlay';
		if (mediaSource.SupportsDirectStream && audioOk) return 'DirectStream';
		return 'Transcode';
	}

	const videoCodecs = ['h264', 'avc', 'vp8'];
	if (capabilities.hevc) videoCodecs.push('hevc', 'h265', 'hev1', 'hvc1', 'dvh1', 'dvhe');
	if (capabilities.av1) videoCodecs.push('av1', 'av01');
	if (capabilities.vp9) videoCodecs.push('vp9');
	const videoCodec = (videoStream.Codec || '').toLowerCase();

	const videoOk = !videoCodec || videoCodecs.includes(videoCodec);
	const containerOk = !container || containerParts.some((part) => VIDEO_CONTAINERS.includes(part));
	const hdrOk = rangeOk(videoStream, capabilities);
	const maxBitrate = options.maxBitrate > 0 ? options.maxBitrate : MAX_BITRATE;
	const bitrateOk = !videoStream.BitRate || videoStream.BitRate <= maxBitrate;

	console.log('[vidaaVideo] Compatibility check:', {videoOk, audioOk, containerOk, hdrOk, bitrateOk});

	const playable = videoOk && audioOk && containerOk && hdrOk && bitrateOk;
	if (mediaSource.SupportsDirectPlay && playable) return 'DirectPlay';
	if (mediaSource.SupportsDirectStream && playable) return 'DirectStream';
	return 'Transcode';
};

export const setDisplayWindow = async () => false;

export const keepScreenOn = async () => true;

// Launching the app again while it runs reloads the page in the VIDAA browser,
// so there is no relaunch event to hear.
export const setupVidaaLifecycle = () => () => {};
