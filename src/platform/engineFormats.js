// What the Prismatic Engine plays, besides the video codecs that depend on the device's own decoder.
import {isBurnInSubtitleCodec, isPgsSubtitleCodec, isTextSubtitleCodec} from '@moonfin/app/src/utils/subtitleCodecs';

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

export const engineDirectPlayProfiles = (videoCodecs) => {
	const AudioCodec = ENGINE_AUDIO_CODECS.join(',');
	return [
		{Container: ENGINE_VIDEO_CONTAINERS.join(','), Type: 'Video', VideoCodec: videoCodecs.join(','), AudioCodec},
		{Container: ENGINE_AUDIO_CONTAINERS.join(','), Type: 'Audio', AudioCodec}
	];
};

// The engine reads every kind out of the file. In a stream the server makes, the bitmaps
// other than PGS still have to be burned in. The first text format here is the one the
// server converts to.
export const ENGINE_SUBTITLE_PROFILES = [
	...['srt', 'subrip', 'vtt', 'webvtt', 'ass', 'ssa', 'mov_text', 'pgs', 'pgssub', 'dvdsub', 'dvbsub', 'xsub'].map((Format) => ({Format, Method: 'Embed'})),
	...['srt', 'vtt', 'ass', 'ssa', 'pgs', 'pgssub'].map((Format) => ({Format, Method: 'External'})),
	...['dvdsub', 'dvbsub'].map((Format) => ({Format, Method: 'Encode'}))
];

// No server is asked to burn in the DivX ones, since Jellyfin takes them for text.
const isInFileBitmap = (codec) => isBurnInSubtitleCodec(codec) || codec?.toLowerCase() === 'xsub';

// Out of a file of its own the engine reads all but the DVD, DVB and DivX bitmaps.
export const engineDrawsSubtitle = (codec, inFile) => isTextSubtitleCodec(codec) || isPgsSubtitleCodec(codec) || (!!inFile && isInFileBitmap(codec));
