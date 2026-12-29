// Playback on Fire TV.
//
// In a build with the Prismatic Engine that's what the page's video element drives, see
// nativeVideo.js. Otherwise the WebView plays through a plain HTML5 video element, and the
// element and its cleanup are the webOS ones, as the visibility handling is either way.
import {isBurnInSubtitleCodec, isPgsSubtitleCodec, isTextSubtitleCodec} from '@moonfin/app/src/utils/subtitleCodecs';
import {videoRangeTypeOf} from '@moonfin/app/src/utils/videoRange';
import {
	getSharedVideoElement as sharedVideoElement,
	cleanupVideoElement as cleanupWebVideoElement,
	waitForDecoderRelease as waitForWebDecoderRelease
} from '@moonfin/platform-webos/video';
import {onShellMessage} from './bridge';
import {ENGINE_AUDIO_CODECS, ENGINE_VIDEO_CODECS, ENGINE_VIDEO_CONTAINERS, MAX_BITRATE} from './deviceProfile';
import {closeNativeVideo, describeNextStream, getNativeVideoElement, isNativePlayerEnabled, isNativeVideoElement, layNativeSubtitles, showNativeSubtitle, zoomNativeVideo} from './nativeVideo';

export {
	getMimeType,
	canRenderEmbeddedPgsInBand,
	setupVisibilityHandler
} from '@moonfin/platform-webos/video';
export {readTrailerManifest} from './youtubeManifest';

export const getSharedVideoElement = () => {
	if (isNativePlayerEnabled()) return getNativeVideoElement();
	const video = sharedVideoElement();
	video.disableRemotePlayback = true;
	return video;
};

// The engine's element is let go of through the shell. Any other element, like the one
// trailers play in, is the WebView's and is cleaned the webOS way.
export const cleanupVideoElement = (video) => (isNativeVideoElement(video) ? closeNativeVideo(video) : cleanupWebVideoElement(video));

// The engine's element is no decoder of the WebView's, so there is nothing to wait for.
export const waitForDecoderRelease = () => (isNativePlayerEnabled() ? Promise.resolve() : waitForWebDecoderRelease());

// The engine reads playlists itself, a growing one included.
export const playsHlsInHost = isNativePlayerEnabled;

let largePicture = false;

export const chooseHostReader = (video, session, {mediaSource, playMethod, isLive, audio}) => {
	if (!isNativeVideoElement(video)) return;
	const picture = mediaSource?.MediaStreams?.find((stream) => stream.Type === 'Video');
	largePicture = picture?.Width > 1920 || picture?.Height > 1080;
	// Only the file itself has every track, and in it the server counts them in the file's order
	const streams = playMethod === 'DirectPlay' ? (mediaSource?.MediaStreams || []).filter((stream) => stream.Type === 'Audio' && !stream.IsExternal) : [];
	describeNextStream({
		live: !!isLive,
		audioTracks: streams.map((stream) => ({language: stream.Language, label: stream.DisplayTitle})),
		audio: audio ? streams.findIndex((stream) => stream.Index === audio.streamIndex) : -1
	});
};

// The engine draws every subtitle over the page. Out of a file of its own it reads all but
// the DVD and DVB bitmaps.
export const drawsSubtitlesInHost = isNativePlayerEnabled;
export const rendersSubtitleInHost = (codec, inFile) => isNativePlayerEnabled() &&
	(isTextSubtitleCodec(codec) || isPgsSubtitleCodec(codec) || (inFile && isBurnInSubtitleCodec(codec)));
export const showHostSubtitle = (video, source) => {
	if (!isNativePlayerEnabled()) return false;
	showNativeSubtitle(false, source);
	return true;
};
export const showSecondHostSubtitle = (source) => isNativePlayerEnabled() && showNativeSubtitle(true, source);
export const layHostSubtitles = layNativeSubtitles;

// A backgrounded app may keep no more than 150 MB and loses the decoder, so the
// player lets go of playback and the user comes back to the details page.
export const leavesPlayerInBackground = true;

// The display coming and going is the shell's news, since the page only hears
// about its own visibility.
export const registerAppStateObserver = (onForeground, onBackground) => {
	const onVisibility = () => (document.hidden ? onBackground?.() : onForeground?.());
	document.addEventListener('visibilitychange', onVisibility);
	const removeDisplay = onShellMessage('DISPLAY_CHANGED', ({connected}) => (connected ? onForeground?.() : onBackground?.()));
	return () => {
		document.removeEventListener('visibilitychange', onVisibility);
		removeDisplay();
	};
};

// The WebView doesn't reliably notice a dropped network, so the shell's word on it
// becomes the online and offline events the no connection screen listens for. The
// first message only reports the state at boot. The remote's menu key comes from the
// shell on release and is raised on the focused element as the context menu key.
export const setupVegaLifecycle = () => {
	let connected = null;
	const removeNetwork = onShellMessage('NETWORK', (payload) => {
		const now = payload?.connected !== false;
		if (connected !== null && now !== connected) window.dispatchEvent(new Event(now ? 'online' : 'offline'));
		connected = now;
	});
	const removeKeys = onShellMessage('KEY', (payload) => {
		if (payload?.key !== 'Menu' || payload.action !== 'up') return;
		const target = document.activeElement || document.body;
		target.dispatchEvent(new window.KeyboardEvent('keydown', {key: 'ContextMenu', keyCode: 93, which: 93, bubbles: true, cancelable: true}));
	});
	return () => {
		removeNetwork();
		removeKeys();
	};
};

const getSupportedAudioCodecs = (capabilities) => {
	if (capabilities.nativePlayer) return ENGINE_AUDIO_CODECS;
	const codecs = ['aac', 'mp3', 'mp2', 'flac', 'opus', 'vorbis', 'pcm_s16le', 'pcm_s24le'];
	if (capabilities.ac3) codecs.push('ac3');
	if (capabilities.eac3) codecs.push('eac3', 'ec3');
	if (capabilities.dts) codecs.push('dts', 'dca');
	return codecs;
};

export const isAudioStreamPlayable = (stream, capabilities) => {
	if (!stream) return false;
	const codec = (stream.Codec || '').toLowerCase();
	return !codec || getSupportedAudioCodecs(capabilities).includes(codec);
};

// No MPEG-TS, since the WebView can't open one
const VIDEO_CONTAINERS = ['mp4', 'm4v', 'mov', 'mkv', 'matroska', 'webm'];

// The decoder limits Amazon lists per stick. The 4K Select takes more H.264
// than the newer sticks and the HD stick takes less VP9. HEVC remuxes play far
// past the 35 Mbps Amazon gives, so HEVC goes up to what Auto asks the server for.
const BITRATE_CAPS = {
	AFTCA002: {h264: 30_000_000, hevc: MAX_BITRATE, vp9: 30_000_000},
	AFTCL001: {h264: 20_000_000, hevc: MAX_BITRATE, vp9: 20_000_000, av1: 25_000_000},
	default: {h264: 20_000_000, hevc: MAX_BITRATE, vp9: 30_000_000, av1: 25_000_000}
};
const CODEC_FAMILY = {h264: 'h264', avc: 'h264', hevc: 'hevc', h265: 'hevc', hev1: 'hevc', hvc1: 'hevc', dvh1: 'hevc', vp9: 'vp9', av1: 'av1', av01: 'av1'};

const decoderBitrateCap = (modelName, videoCodec) => {
	const caps = BITRATE_CAPS[modelName] || BITRATE_CAPS.default;
	return caps[CODEC_FAMILY[videoCodec]] || 40_000_000;
};
const AUDIO_CONTAINERS = ['mp3', 'aac', 'm4a', 'm4b', 'flac', 'ogg', 'oga', 'opus', 'wav', 'webma'];

// Without Dolby Vision of its own the WebView plays the base layer of a dual
// layer file and nothing else of the Dolby kind.
const rangeOk = (videoStream, capabilities) => {
	const rangeType = (videoRangeTypeOf(videoStream) || '').toUpperCase();
	if (!rangeType || rangeType === 'SDR') return true;
	// Profile 7 and DOVIInvalid play as their HDR10 base layer, though their names don't say HDR10
	if (rangeType === 'DOVIWITHEL' || rangeType === 'DOVIINVALID') return capabilities.hdr10;
	if (rangeType.startsWith('DOVIWITH')) {
		if (rangeType.includes('HDR10')) return capabilities.hdr10;
		if (rangeType.includes('HLG')) return capabilities.hlg;
		return rangeType.includes('SDR');
	}
	if (rangeType.includes('DOVI') || rangeType.includes('DOLBY') || rangeType === 'DV') return false;
	if (rangeType.includes('HLG')) return capabilities.hlg || capabilities.hdr10;
	if (rangeType.includes('HDR')) return capabilities.hdr10;
	return true;
};

export const getPlayMethod = (mediaSource, capabilities, options = {}) => {
	if (!mediaSource) return 'Transcode';

	const container = (mediaSource.Container || '').toLowerCase();
	const containerParts = container.split(',').map((part) => part.trim());
	const streams = mediaSource.MediaStreams || [];
	const videoStream = streams.find((stream) => stream.Type === 'Video');
	const audioStreams = streams.filter((stream) => stream.Type === 'Audio');

	const audioOk = audioStreams.length === 0 || audioStreams.some((stream) => isAudioStreamPlayable(stream, capabilities));

	// Music plays in an audio element of the WebView's, with the engine or without it
	if (!videoStream && capabilities.nativePlayer) return getPlayMethod(mediaSource, {...capabilities, nativePlayer: false, ac3: false, eac3: false, dts: false}, options);

	if (!videoStream) {
		const audioContainerOk = !container || containerParts.some((part) => AUDIO_CONTAINERS.includes(part));
		if (mediaSource.SupportsDirectPlay && audioOk && audioContainerOk) return 'DirectPlay';
		if (mediaSource.SupportsDirectStream && audioOk) return 'DirectStream';
		return 'Transcode';
	}

	const videoCodecs = ['h264', 'avc', 'vp8'];
	if (capabilities.hevc) videoCodecs.push('hevc', 'h265', 'hev1', 'hvc1', 'dvh1');
	if (capabilities.av1) videoCodecs.push('av1', 'av01');
	if (capabilities.vp9) videoCodecs.push('vp9');
	const videoCodec = (videoStream.Codec || '').toLowerCase();

	if (capabilities.nativePlayer) videoCodecs.push(...ENGINE_VIDEO_CODECS);
	const containers = capabilities.nativePlayer ? ENGINE_VIDEO_CONTAINERS : VIDEO_CONTAINERS;

	const videoOk = !videoCodec || videoCodecs.includes(videoCodec);
	const containerOk = !container || containerParts.some((part) => containers.includes(part));
	const hdrOk = rangeOk(videoStream, capabilities);
	const maxBitrate = options.maxBitrate > 0 ? options.maxBitrate : decoderBitrateCap(capabilities.modelName, videoCodec);
	const bitrateOk = !videoStream.BitRate || videoStream.BitRate <= maxBitrate;

	const interlaceOk = !capabilities.nativePlayer || !videoStream.IsInterlaced;

	const playable = videoOk && audioOk && containerOk && hdrOk && bitrateOk && interlaceOk;
	if (mediaSource.SupportsDirectPlay && playable) return 'DirectPlay';
	if (mediaSource.SupportsDirectStream && playable) return 'DirectStream';
	return 'Transcode';
};

export const setDisplayWindow = async ({mode}) => isNativePlayerEnabled() && zoomNativeVideo(mode);

// The engine's own limit, since the system can't cut a larger picture around its middle.
// shortcut: goes by the file's size, so text comes out too large in Fill when the server scaled
// a wide film down. Ask the engine once it tells its picture's size.
export const keepsPictureWhole = () => largePicture;

export const keepScreenOn = async () => true;
