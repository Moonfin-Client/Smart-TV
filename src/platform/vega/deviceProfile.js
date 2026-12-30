// The WebView answers canPlayType honestly for the codecs that matter here and the shell
// reports the display, so nothing is read from OS version tables. The Prismatic Engine uses
// the same decoders as the WebView for the newer video codecs, and decodes the rest and all
// sound itself.
import {bootData} from './bridge';
import {modelFromUserAgent} from './deviceInfo';
import {isNativePlayerEnabled, nativePlayerAvailable} from './nativeVideo';

export const MAX_BITRATE = 120_000_000;

// These sticks decode 4K and scale it down themselves when they output 1080p.
const UHD_MODELS = ['AFTCA002', 'AFTCR001'];

// Amazon rates the Fire TV Stick HD's H.264 decoder up to Level 4.
const H264_LEVEL_CAPS = {AFTCL001: '40'};

// What the engine plays past the WebView's formats. VC-1 is left to the server, since nobody
// has seen a stick keep up with it.
export const ENGINE_VIDEO_CODECS = ['mpeg2video', 'mpeg4', 'mpeg1video', 'msmpeg4v2', 'msmpeg4v3', 'h263', 'flv1', 'theora', 'wmv1', 'wmv2'];
// Emby names a live channel's container mpegts and matches names exactly
export const ENGINE_VIDEO_CONTAINERS = ['mp4', 'm4v', 'mov', 'mkv', 'matroska', 'webm', 'ts', 'mpegts', 'm2ts', 'hls', '3gp', 'asf', 'avi', 'flv', 'mpeg', 'mpg', 'mxf', 'ogg', 'ogm', 'ogv', 'rm', 'vob', 'wmv', 'wtv', 'xvid'];
export const ENGINE_AUDIO_CODECS = [
	'aac', 'aac_latm', 'mp3', 'mp2', 'ac3', 'eac3', 'truehd', 'mlp', 'dts', 'dca', 'flac', 'alac', 'opus', 'vorbis',
	'pcm_s16le', 'pcm_s24le', 'pcm_s32le', 'pcm_s16be', 'pcm_s24be', 'pcm_f32le', 'pcm_u8', 'pcm_bluray', 'pcm_dvd', 'pcm_alaw', 'pcm_mulaw',
	'adpcm_ima_wav', 'adpcm_ms', 'amr_nb', 'amr_wb', 'ape', 'tta', 'wavpack', 'wmapro', 'wmav1', 'wmav2'
];
export const ENGINE_AUDIO_CONTAINERS = [
	'mp3', 'aac', 'm4a', 'm4b', 'mp4', 'flac', 'alac', 'ogg', 'oga', 'opus', 'wav', 'webm', 'webma', 'mka', 'matroska',
	'aiff', 'aif', 'ac3', 'eac3', 'dts', 'amr', 'ape', 'wv', 'tta', 'wma', 'asf'
];

let cachedCapabilities = null;
let probeElement = null;

const canPlay = (type) => {
	if (!probeElement) probeElement = document.createElement('video');
	return !!probeElement.canPlayType(type).replace(/no/, '');
};

export const clearCapabilitiesCache = () => {
	cachedCapabilities = null;
};

const detectVegaVersion = () => bootData()?.os?.version || '';

export const getDeviceCapabilities = async () => {
	if (cachedCapabilities) return cachedCapabilities;

	const display = bootData()?.display;
	const hdr = display?.hdr || [];
	const version = detectVegaVersion();
	const model = modelFromUserAgent(navigator.userAgent);
	const nativePlayer = isNativePlayerEnabled();

	cachedCapabilities = {
		modelName: model || 'Fire TV',
		vegaVersionDisplay: version ? `Vega OS ${version}` : 'Vega OS',
		nativePlayer,
		nativePlayerAvailable: nativePlayerAvailable(),
		// The WebView always plays a file's first audio track, and the engine any of them
		selectsAnyAudioTrack: nativePlayer,

		uhd: (display?.width || window.screen.width) >= 3840 || UHD_MODELS.includes(model),
		uhd8K: false,

		hdr10: hdr.includes('hdr10'),
		hdr10Plus: hdr.includes('hdr10plus'),
		hlg: hdr.includes('hlg'),
		dolbyVision: false,

		hevc: canPlay('video/mp4; codecs="hvc1.2.4.L153.B0"'),
		av1: nativePlayer || canPlay('video/mp4; codecs="av01.0.08M.08"'),
		vp9: canPlay('video/mp4; codecs="vp09.02.10.10"'),

		ac3: nativePlayer || canPlay('audio/mp4; codecs="ac-3"'),
		eac3: nativePlayer || canPlay('audio/mp4; codecs="ec-3"'),
		dts: nativePlayer || canPlay('audio/mp4; codecs="dtsc"'),
		flac: true,
		opus: true,

		// Chromium plays Matroska through its WebM demuxer but never says so in canPlayType
		mkv: true,
		webm: true,
		// The WebView fails to open a TS file or live channel, so the server remuxes it to HLS
		ts: nativePlayer,

		nativeHls: nativePlayer || canPlay('application/vnd.apple.mpegurl'),

		// Remuxes play far past the HEVC rate Amazon lists, so Auto asks for as much as the profile
		// takes and the server copies them instead of re-encoding.
		autoMaxBitrate: MAX_BITRATE
	};

	return cachedCapabilities;
};

// Dual layer Dolby Vision carries a base layer the WebView can play on its own,
// so those files are accepted for the base layer they carry.
const buildVideoRangeTypes = (caps) => {
	const rangeTypes = ['SDR', 'DOVIWithSDR'];
	if (caps.hdr10) rangeTypes.push('HDR10', 'HDR10Plus', 'DOVIWithHDR10', 'DOVIWithHDR10Plus', 'DOVIWithEL', 'DOVIWithELHDR10Plus', 'DOVIInvalid');
	if (caps.hlg) rangeTypes.push('HLG', 'DOVIWithHLG');
	return rangeTypes.join('|');
};

const buildVideoCodecs = (caps) => {
	const codecs = ['h264'];
	if (caps.hevc) codecs.push('hevc', 'dvh1');
	if (caps.av1) codecs.push('av1');
	return codecs;
};

const buildAudioCodecs = (caps) => {
	const codecs = ['aac', 'mp3', 'opus', 'flac'];
	if (caps.ac3) codecs.push('ac3');
	if (caps.eac3) codecs.push('eac3');
	if (caps.dts) codecs.push('dca', 'dts');
	return codecs;
};

const buildDirectPlayProfiles = (caps) => {
	const videoCodecs = buildVideoCodecs(caps).join(',');
	const audioCodecs = buildAudioCodecs(caps).join(',');
	const tsAudioCodecs = ['aac', 'mp2', 'mp3'].concat(caps.ac3 ? ['ac3'] : [], caps.eac3 ? ['eac3'] : []).join(',');
	const webmVideoCodecs = ['vp8'].concat(caps.vp9 ? ['vp9'] : [], caps.av1 ? ['av1'] : []).join(',');

	if (caps.nativePlayer) {
		const AudioCodec = ENGINE_AUDIO_CODECS.join(',');
		return [
			{Container: ENGINE_VIDEO_CONTAINERS.join(','), Type: 'Video', VideoCodec: [videoCodecs, webmVideoCodecs, ...ENGINE_VIDEO_CODECS].join(','), AudioCodec},
			{Container: ENGINE_AUDIO_CONTAINERS.join(','), Type: 'Audio', AudioCodec}
		];
	}

	const profiles = [
		{Container: 'webm', Type: 'Video', VideoCodec: webmVideoCodecs, AudioCodec: 'vorbis,opus'},
		{Container: 'mp4,m4v', Type: 'Video', VideoCodec: videoCodecs, AudioCodec: audioCodecs},
		{Container: 'mkv', Type: 'Video', VideoCodec: videoCodecs + (caps.vp9 ? ',vp9' : ''), AudioCodec: audioCodecs + ',vorbis,pcm_s16le,pcm_s24le'},
		{Container: 'mov', Type: 'Video', VideoCodec: videoCodecs, AudioCodec: audioCodecs},
		{Container: 'mp3', Type: 'Audio'},
		{Container: 'flac', Type: 'Audio'},
		{Container: 'aac', Type: 'Audio'},
		{Container: 'ogg', Type: 'Audio'},
		{Container: 'wav', Type: 'Audio'},
		{Container: 'webm', AudioCodec: 'opus', Type: 'Audio'},
		{Container: 'm4a', AudioCodec: 'aac', Type: 'Audio'},
		{Container: 'm4b', AudioCodec: 'aac', Type: 'Audio'}
	];
	// A server side HLS source arrives as TS, and the WebView's HLS player pulls H.264, AAC
	// and MPEG audio out of a TS segment and nothing else, so an HEVC track in there would
	// play as audio over a black picture.
	if (caps.nativeHls) {
		profiles.push({Container: 'hls', Type: 'Video', VideoCodec: 'h264', AudioCodec: tsAudioCodecs});
	}
	return profiles;
};

const AUDIO_TRANSCODING_PROFILES = [
	{Container: 'mp3', Type: 'Audio', AudioCodec: 'mp3', Context: 'Streaming', Protocol: 'http'},
	{Container: 'aac', Type: 'Audio', AudioCodec: 'aac', Context: 'Streaming', Protocol: 'http'}
];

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

// The engine reads every kind out of the file. In a stream the server makes, the bitmaps
// other than PGS still have to be burned in. The first text format here is the one the
// server converts to.
const ENGINE_SUBTITLE_PROFILES = [
	...['srt', 'subrip', 'vtt', 'webvtt', 'ass', 'ssa', 'mov_text', 'pgs', 'pgssub', 'dvdsub', 'dvbsub'].map((Format) => ({Format, Method: 'Embed'})),
	...['srt', 'vtt', 'ass', 'ssa', 'pgs', 'pgssub'].map((Format) => ({Format, Method: 'External'})),
	...['dvdsub', 'dvbsub'].map((Format) => ({Format, Method: 'Encode'}))
];

export const getJellyfinDeviceProfile = async () => {
	const caps = await getDeviceCapabilities();
	const videoRangeTypes = buildVideoRangeTypes(caps);
	const hlsAudioCodecs = ['aac', 'mp2'].concat(caps.ac3 ? ['ac3'] : [], caps.eac3 ? ['eac3'] : []).join(',');

	// Transcodes go out as fMP4, which carries HEVC where a TS segment only gets H.264 through.
	// The server takes the first codec it's allowed to encode, so HEVC comes only from a server
	// with HEVC encoding on. Segments are 2 seconds because the WebView can't take in a 6 second
	// one from a high bitrate remux.
	const hlsVideoCodecs = caps.hevc ? 'hevc,h264' : 'h264';
	// Without a TS profile Jellyfin answers a live channel with a bare stream the WebView can't
	// open. It sits after fMP4 so everything else still gets fMP4, and stays H.264 because an
	// HEVC track in TS plays black.
	const liveProfile = {Container: 'ts', Type: 'Video', AudioCodec: 'aac', VideoCodec: 'h264', Context: 'Streaming', Protocol: 'hls', MaxAudioChannels: caps.nativeHls ? '6' : '2', MinSegments: '1', BreakOnNonKeyFrames: false};
	const transcodingProfiles = [
		...(caps.nativeHls
			? [{Container: 'mp4', Type: 'Video', AudioCodec: hlsAudioCodecs, VideoCodec: hlsVideoCodecs, Context: 'Streaming', Protocol: 'hls', MaxAudioChannels: '6', MinSegments: '1', SegmentLength: 2, BreakOnNonKeyFrames: false}, liveProfile]
			: [liveProfile]),
		{Container: 'mp4', Type: 'Video', AudioCodec: 'aac', VideoCodec: 'h264', Context: 'Static'},
		...AUDIO_TRANSCODING_PROFILES
	];

	const codecProfiles = [
		{
			Type: 'Video',
			Codec: 'h264',
			Conditions: [
				{Condition: 'EqualsAny', Property: 'VideoProfile', Value: `high|main|baseline|constrained baseline${caps.nativePlayer ? '|high 10' : ''}`, IsRequired: false},
				{Condition: 'EqualsAny', Property: 'VideoRangeType', Value: 'SDR', IsRequired: false},
				{Condition: 'LessThanEqual', Property: 'VideoLevel', Value: H264_LEVEL_CAPS[caps.modelName] || (caps.uhd ? '51' : '42'), IsRequired: false}
			]
		},
		{
			Type: 'Video',
			Codec: 'hevc',
			Conditions: [
				{Condition: 'EqualsAny', Property: 'VideoProfile', Value: 'main|main 10', IsRequired: false},
				{Condition: 'EqualsAny', Property: 'VideoRangeType', Value: videoRangeTypes, IsRequired: false},
				{Condition: 'LessThanEqual', Property: 'VideoLevel', Value: caps.uhd ? '153' : '123', IsRequired: false}
			]
		},
		{
			Type: 'Video',
			Codec: 'dvh1',
			Conditions: [
				{Condition: 'EqualsAny', Property: 'VideoRangeType', Value: videoRangeTypes, IsRequired: false},
				{Condition: 'LessThanEqual', Property: 'VideoLevel', Value: caps.uhd ? '153' : '123', IsRequired: false}
			]
		},
		{
			Type: 'Video',
			Codec: caps.nativePlayer ? 'vp9,av1' : 'vp9',
			Conditions: [
				{Condition: 'EqualsAny', Property: 'VideoRangeType', Value: videoRangeTypes, IsRequired: false}
			]
		},
		{
			Type: 'VideoAudio',
			Codec: 'flac',
			Conditions: [
				{Condition: 'LessThanEqual', Property: 'AudioChannels', Value: '8', IsRequired: false}
			]
		},
		caps.nativePlayer ? {
			// The stick's decoder hands over an interlaced picture with its lines woven, so the
			// server takes them apart
			Type: 'Video',
			Conditions: [
				{Condition: 'NotEquals', Property: 'IsInterlaced', Value: 'true', IsRequired: false}
			]
		} : {
			// The WebView always plays a file's first audio track, so picking any other one has the
			// server remux the stream with it.
			Type: 'VideoAudio',
			Conditions: [
				{Condition: 'Equals', Property: 'IsSecondaryAudio', Value: 'false', IsRequired: false}
			]
		}
	];

	return {
		Name: 'Moonfin Fire TV',
		MaxStreamingBitrate: MAX_BITRATE,
		MaxStaticBitrate: MAX_BITRATE,
		MaxStaticMusicBitrate: 40_000_000,
		MusicStreamingTranscodingBitrate: 384_000,
		DirectPlayProfiles: buildDirectPlayProfiles(caps),
		TranscodingProfiles: transcodingProfiles,
		CodecProfiles: codecProfiles,
		SubtitleProfiles: caps.nativePlayer ? ENGINE_SUBTITLE_PROFILES : SUBTITLE_PROFILES,
		ResponseProfiles: [
			{Type: 'Video', Container: 'm4v', MimeType: 'video/mp4'},
			{Type: 'Video', Container: 'mkv', MimeType: 'video/x-matroska'}
		]
	};
};

// H.264 and stereo AAC only, for the hls.js retry after a native transcode fails.
export const getH264FallbackProfile = async () => {
	const profile = await getJellyfinDeviceProfile();
	profile.TranscodingProfiles = [
		{Container: 'ts', Type: 'Video', AudioCodec: 'aac', VideoCodec: 'h264', Context: 'Streaming', Protocol: 'hls', MaxAudioChannels: '2', MinSegments: '1', BreakOnNonKeyFrames: false},
		{Container: 'mp4', Type: 'Video', AudioCodec: 'aac', VideoCodec: 'h264', Context: 'Static'},
		...AUDIO_TRANSCODING_PROFILES
	];
	return profile;
};
