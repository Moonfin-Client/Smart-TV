// What WebView2 on Xbox can play, and the Jellyfin profile that says so.
//
// A format is offered only when the WebView's canPlayType and the host's report of the
// hardware and display both allow it. Without the host the profile stays at 1080p H.264,
// which every console plays. The WebView's answers for sound hold: AC-3, E-AC-3, Opus and
// Vorbis play where it says so, and DTS and TrueHD play the picture in silence. HDR, VP9 and
// AV1 aren't offered, since real files of those haven't been shown to play.
//
// The WebView gets no hardware decoder for H.264, so it's decoded by the processor and
// stays at 1080p. HEVC goes through the console's decoder and is the only codec offered in
// 4K. On the Series consoles the WebView says yes to HEVC every way it's asked and then
// turns the decoder away, so a console that has refused two different files is offered
// H.264 from then on.
//
// With the console's own player the WebView's answers don't matter. HEVC goes by the host,
// HDR10 by the display, Dolby Vision by the display and console together, the player
// decodes every common sound format, and WebM and MPEG-TS files are read as they are.
//
// The Prismatic Engine plays every format in ../engineFormats.js, and turns HDR and Dolby
// Vision into what the display is in.
import {isBurnInSubtitleCodec} from '@moonfin/app/src/utils/subtitleCodecs';
import {ENGINE_SUBTITLE_PROFILES, ENGINE_VIDEO_CODECS, engineDirectPlayProfiles} from '../engineFormats';
import {bootData, engineAvailable} from './bridge';
import {modelName} from './deviceInfo';
import {isDolbyVisionEnabled, isEngineEnabled, isNativePlayerEnabled} from './nativeVideo';

const HEVC_REFUSALS_KEY = 'moonfin:xboxHevcRefusals';
const HEVC_REFUSAL_LIMIT = 2;

// Without the console's Dolby Vision processor, Dolby Vision over an HDR10 base layer plays
// as HDR10, since the player decodes the base and leaves the Dolby Vision data alone.
// Transcodes always keep this list, since only a file the host opens itself gets tagged for
// the processor.
const HDR10_RANGE_TYPES = 'SDR|HDR10|HDR10Plus|DOVIWithHDR10|DOVIWithHDR10Plus|DOVIWithEL|DOVIWithELHDR10Plus|DOVIInvalid';
// Profile 5 has no base layer to fall back on, and the HLG and SDR bases of profiles 8.4 and
// 8.2 aren't offered on their own, so these only play through the processor.
const DOLBY_VISION_ONLY_RANGE_TYPES = 'DOVI|DOVIWithHLG|DOVIWithSDR';

// The console's processor decodes these for the engine, and it's too slow for them in 4K.
export const ENGINE_1080P_CODECS = ['vc1', 'vp8', 'vp9', 'av1', ...ENGINE_VIDEO_CODECS];

let cachedCapabilities = null;
let cachedFor = null;
let probeElement = null;

const canPlay = (type) => {
	if (!probeElement) probeElement = document.createElement('video');
	return !!probeElement.canPlayType(type).replace(/no/, '');
};

const hevcRefusals = () => {
	try {
		const kept = JSON.parse(window.localStorage.getItem(HEVC_REFUSALS_KEY));
		return Array.isArray(kept) ? kept : [];
	} catch (e) {
		return [];
	}
};

export const clearCapabilitiesCache = () => {
	cachedCapabilities = null;
};

export const noteHevcRefusal = (sourceId) => {
	const refused = hevcRefusals();
	if (!sourceId || refused.includes(sourceId)) return;
	refused.push(sourceId);
	try {
		window.localStorage.setItem(HEVC_REFUSALS_KEY, JSON.stringify(refused));
	} catch (e) {
		// Without storage the console just doesn't remember
	}
	if (refused.length >= HEVC_REFUSAL_LIMIT) clearCapabilitiesCache();
};

const detectXboxVersion = () => bootData()?.os?.version || '';

const consoleHasDolbyVision = () => {
	const {display, dolbyVision} = bootData() || {};
	return !!display?.hdr?.includes?.('dolbyvision') && Array.isArray(dolbyVision?.effect) && dolbyVision.effect.length > 0;
};

export const showsDolbyVision = () => consoleHasDolbyVision() && isDolbyVisionEnabled();

// A console set to 1080p on a 4K display answers no to 4K, but the engine fits the picture to
// either size, and HDR switches the display to 4K anyway.
const has4KMode = (display) => Array.isArray(display.modes) && display.modes.some((mode) => mode.width >= 3840);

export const getDeviceCapabilities = async () => {
	const engine = isEngineEnabled();
	const nativePlayer = engine || isNativePlayerEnabled();
	const player = engine ? 'engine' : nativePlayer;
	if (cachedCapabilities && cachedFor === player) return cachedCapabilities;

	const protection = bootData()?.protection || {};
	const display = bootData()?.display || {};
	const hdr = Array.isArray(display.hdr) ? display.hdr : [];
	const version = detectXboxVersion();
	const hevc = nativePlayer
		? protection.hevc === true
		: protection.hevc === true && canPlay('video/mp4; codecs="hvc1.1.6.L120.90"') && hevcRefusals().length < HEVC_REFUSAL_LIMIT;

	cachedFor = player;
	cachedCapabilities = {
		modelName: modelName() || 'Xbox',
		xboxVersionDisplay: version ? `Xbox OS ${version}` : 'Xbox OS',
		nativePlayer,
		engine,
		// Whatever the setting says, so Settings knows to offer it
		engineAvailable: engineAvailable(),
		// The host's players list the file's audio tracks and switch them. The WebView's own element has none.
		selectsAnyAudioTrack: nativePlayer,

		// The page is laid out at 1080p whatever the display, so 4K is the host's to report
		uhd: hevc && (protection.uhd === true || (engine && has4KMode(display))),
		uhd8K: false,

		hdr10: nativePlayer && hdr.includes('hdr10'),
		hdr10Plus: false,
		hlg: false,
		// Whatever the setting says, so Settings knows to offer it
		consoleDolbyVision: consoleHasDolbyVision(),
		dolbyVision: showsDolbyVision(),

		hevc,
		av1: engine,
		vp9: engine,

		ac3: nativePlayer || canPlay('audio/mp4; codecs="ac-3"'),
		eac3: nativePlayer || canPlay('audio/mp4; codecs="ec-3"'),
		// The WebView plays a file with DTS or TrueHD in it without a sound, whatever it's asked
		dts: nativePlayer,
		flac: true,
		opus: nativePlayer || canPlay('audio/webm; codecs="opus"'),
		vorbis: nativePlayer || canPlay('audio/webm; codecs="vorbis"'),

		mkv: true,
		webm: nativePlayer,
		ts: nativePlayer,

		nativeHls: nativePlayer || canPlay('application/vnd.apple.mpegurl'),

		// A console is often on a wireless link that carries a fraction of what it plays
		fitsBitrateToLink: true,
		// The WebView's HEVC decoder shows some files with a quarter of their frames missing
		watchesDroppedFrames: !nativePlayer
	};

	return cachedCapabilities;
};

// The console player decodes the older disc and broadcast formats too, which the WebView has no decoder for
const buildVideoCodecs = (caps) => ['h264', ...(caps.hevc ? ['hevc'] : []), ...(caps.nativePlayer ? ['mpeg2video', 'mpeg4', 'vc1'] : [])];

const buildAudioCodecs = (caps) => {
	const codecs = ['aac', 'mp3', 'flac'];
	if (caps.ac3) codecs.push('ac3');
	if (caps.eac3) codecs.push('eac3');
	if (caps.opus) codecs.push('opus');
	if (caps.dts) codecs.push('dts', 'truehd');
	return codecs;
};

const buildDirectPlayProfiles = (caps) => {
	if (caps.engine) return engineDirectPlayProfiles(['h264', ...(caps.hevc ? ['hevc'] : []), ...ENGINE_1080P_CODECS]);

	const videoCodecs = buildVideoCodecs(caps).join(',');
	const audioCodecs = buildAudioCodecs(caps).join(',');

	// Matroska also carries Vorbis and plain PCM, which MP4 doesn't
	const mkvAudioCodecs = audioCodecs + (caps.vorbis ? ',vorbis' : '') + ',pcm_s16le,pcm_s24le';

	const profiles = [
		{Container: 'mp4,m4v', Type: 'Video', VideoCodec: videoCodecs, AudioCodec: audioCodecs},
		{Container: 'mkv', Type: 'Video', VideoCodec: videoCodecs, AudioCodec: mkvAudioCodecs},
		{Container: 'mov', Type: 'Video', VideoCodec: videoCodecs, AudioCodec: 'aac'},
		...(caps.webm ? [{Container: 'webm', Type: 'Video', VideoCodec: videoCodecs, AudioCodec: 'opus,vorbis'}] : []),
		// Emby names a live channel's container mpegts and matches names exactly
		...(caps.ts ? [{Container: 'ts,mpegts', Type: 'Video', VideoCodec: videoCodecs, AudioCodec: audioCodecs}] : []),
		{Container: 'mp3', Type: 'Audio'},
		{Container: 'flac', Type: 'Audio'},
		{Container: 'aac', Type: 'Audio'},
		{Container: 'wav', Type: 'Audio'},
		...(caps.vorbis || caps.opus ? [{Container: 'ogg', Type: 'Audio'}] : []),
		{Container: 'm4a', AudioCodec: 'aac', Type: 'Audio'},
		{Container: 'm4b', AudioCodec: 'aac', Type: 'Audio'}
	];
	if (caps.nativeHls) {
		profiles.push({Container: 'hls', Type: 'Video', VideoCodec: 'h264', AudioCodec: 'aac,mp3'});
	}
	return profiles;
};

const SUBTITLE_PROFILES = [
	{Format: 'vtt', Method: 'External'},
	{Format: 'srt', Method: 'External'},
	{Format: 'ass', Method: 'External'},
	{Format: 'ssa', Method: 'External'},
	{Format: 'sub', Method: 'Encode'},
	{Format: 'smi', Method: 'Encode'},
	{Format: 'ttml', Method: 'External'},
	{Format: 'pgssub', Method: 'External'},
	{Format: 'dvdsub', Method: 'Encode'},
	{Format: 'dvbsub', Method: 'Encode'}
];

// The console player draws the DVD and DVB bitmaps itself, so those stay in the file
// instead of being burned in by the server
const buildSubtitleProfiles = (caps) => caps.engine ? ENGINE_SUBTITLE_PROFILES : SUBTITLE_PROFILES.map((profile) => (caps.nativePlayer && isBurnInSubtitleCodec(profile.Format) ? {...profile, Method: 'Embed'} : profile));

// Every transcode is AAC over HLS. The WebView gets H.264 and stereo in TS segments,
// which hls.js plays wherever it has no HLS player of its own. The console player
// gets up to 7.1 in fMP4 segments, since TS can't carry AAC past 5.1. HEVC trails
// H.264 there, so the server still encodes H.264 but can copy an HEVC video when
// only the audio needs work.
const buildTranscodingProfiles = (caps) => [
	{Container: caps.nativePlayer ? 'mp4' : 'ts', Type: 'Video', AudioCodec: 'aac', VideoCodec: caps.nativePlayer && caps.hevc ? 'h264,hevc' : 'h264', Context: 'Streaming', Protocol: 'hls', MaxAudioChannels: caps.nativePlayer ? '8' : '2', MinSegments: '1', BreakOnNonKeyFrames: false},
	{Container: 'mp4', Type: 'Video', AudioCodec: 'aac', VideoCodec: 'h264', Context: 'Static'},
	{Container: 'mp3', Type: 'Audio', AudioCodec: 'mp3', Context: 'Streaming', Protocol: 'http'},
	{Container: 'aac', Type: 'Audio', AudioCodec: 'aac', Context: 'Streaming', Protocol: 'http'}
];

export const getJellyfinDeviceProfile = async () => {
	const caps = await getDeviceCapabilities();
	// The engine turns HDR into SDR itself where the display has none
	const hevcRanges = caps.engine ? `${HDR10_RANGE_TYPES}|HLG` : caps.hdr10 ? HDR10_RANGE_TYPES : 'SDR';
	const playsDolbyVision = caps.engine || caps.dolbyVision;

	const codecProfiles = [
		{
			Type: 'Video',
			Codec: 'h264',
			Conditions: [
				{Condition: 'EqualsAny', Property: 'VideoProfile', Value: 'high|main|baseline|constrained baseline', IsRequired: false},
				{Condition: 'EqualsAny', Property: 'VideoRangeType', Value: 'SDR', IsRequired: false},
				{Condition: 'LessThanEqual', Property: 'VideoLevel', Value: '42', IsRequired: false}
			]
		},
		// The server applies video codec profiles last to first, so this one decides a transcode,
		// which may only copy Dolby Vision that has an HDR10 base
		...(playsDolbyVision ? [{
			Type: 'Video',
			Container: 'hls',
			Codec: 'hevc',
			Conditions: [
				{Condition: 'EqualsAny', Property: 'VideoRangeType', Value: hevcRanges, IsRequired: false}
			]
		}] : []),
		{
			Type: 'Video',
			Codec: 'hevc',
			Conditions: [
				{Condition: 'EqualsAny', Property: 'VideoProfile', Value: 'main|main 10', IsRequired: false},
				{Condition: 'EqualsAny', Property: 'VideoRangeType', Value: playsDolbyVision ? `${hevcRanges}|${DOLBY_VISION_ONLY_RANGE_TYPES}` : hevcRanges, IsRequired: false},
				{Condition: 'LessThanEqual', Property: 'VideoLevel', Value: '153', IsRequired: false},
				// A 1080p file is often marked with a 4K level, so the size is held by itself
				...(caps.uhd ? [] : [{Condition: 'LessThanEqual', Property: 'Width', Value: '1920', IsRequired: false}])
			]
		},
		...(caps.engine ? [{
			Type: 'Video',
			Codec: ENGINE_1080P_CODECS.join(','),
			Conditions: [
				{Condition: 'LessThanEqual', Property: 'Width', Value: '1920', IsRequired: false}
			]
		}] : []),
		{
			Type: 'VideoAudio',
			Codec: 'flac',
			Conditions: [
				{Condition: 'LessThanEqual', Property: 'AudioChannels', Value: '8', IsRequired: false}
			]
		}
	];

	return {
		Name: 'Moonfin Xbox',
		MaxStreamingBitrate: 120_000_000,
		MaxStaticBitrate: 120_000_000,
		MaxStaticMusicBitrate: 40_000_000,
		MusicStreamingTranscodingBitrate: 384_000,
		DirectPlayProfiles: buildDirectPlayProfiles(caps),
		TranscodingProfiles: buildTranscodingProfiles(caps),
		CodecProfiles: codecProfiles,
		SubtitleProfiles: buildSubtitleProfiles(caps),
		ResponseProfiles: [
			{Type: 'Video', Container: 'm4v', MimeType: 'video/mp4'},
			{Type: 'Video', Container: 'mkv', MimeType: 'video/x-matroska'}
		]
	};
};

// The retry after a failed transcode asks for H.264 alone.
export const getH264FallbackProfile = async () => {
	const profile = await getJellyfinDeviceProfile();
	return {...profile, TranscodingProfiles: profile.TranscodingProfiles.map((entry) => (entry.Type === 'Video' ? {...entry, VideoCodec: 'h264'} : entry))};
};
