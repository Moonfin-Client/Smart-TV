const normalizeToken = (value) => String(value || '').toUpperCase().replace(/[^A-Z0-9]+/g, '');

const rangeToken = (videoStream) => {
	const raw = [videoStream.VideoRangeType, videoStream.ExtendedVideoType, videoStream.VideoRange]
		.find((value) => typeof value === 'string' && value.trim() !== '') || '';
	return normalizeToken(raw.replace(/\+/g, 'PLUS'));
};

// The HDR format a stream carries, from whichever range field the server filled in. Emby types it
// in ExtendedVideoType and writes VideoRange as prose, HDR 10 rather than HDR10, so the value is
// squashed first, with + spelled out so HDR 10+ doesn't read as HDR10.
export const videoRangeLabel = (videoStream) => {
	if (!videoStream) return 'SDR';
	const range = rangeToken(videoStream);

	if (range.indexOf('DOVI') !== -1 || range.indexOf('DOLBYVISION') !== -1) return 'Dolby Vision';
	// Ahead of HDR10, which its own name would match first.
	if (range.indexOf('HDR10PLUS') !== -1) return 'HDR10+';
	if (range.indexOf('HDR10') !== -1) return 'HDR10';
	if (range.indexOf('HLG') !== -1 || range.indexOf('HYPERLOGGAMMA') !== -1) return 'HLG';
	if (range.indexOf('HDR') !== -1) return 'HDR';
	return 'SDR';
};

const isHdrVideoStream = (videoStream) => videoRangeLabel(videoStream) !== 'SDR';

// Emby sub types whose base layer is plain HDR10, so a decoder that skips the Dolby Vision
// metadata still renders the picture the file carries.
const HDR10_COMPATIBLE_EMBY_SUB_TYPES = ['DOVIPROFILE61', 'DOVIPROFILE81'];

// Jellyfin's VideoRangeType for the stream. Emby leaves that off and types Dolby Vision in
// ExtendedVideoType, or the VideoRange it derives from it, with the profile in ExtendedVideoSubType
// such as DoviProfile81, where the first digit is the profile. That reads as the range type Jellyfin
// gives the same file, so the checks written against Jellyfin's names hold for both. A Dolby Vision
// stream with no profile to go by can only ask for a Dolby Vision decoder.
export const videoRangeTypeOf = (videoStream) => {
	if (!videoStream) return '';
	if (videoStream.VideoRangeType) return videoStream.VideoRangeType;
	const type = normalizeToken(videoStream.ExtendedVideoType) || normalizeToken(videoStream.VideoRange);
	if (type !== 'DOLBYVISION') return '';
	const subType = normalizeToken(videoStream.ExtendedVideoSubType);
	if (HDR10_COMPATIBLE_EMBY_SUB_TYPES.indexOf(subType) !== -1) return 'DOVIWithHDR10';
	if (subType.indexOf('DOVIPROFILE5') === 0) return 'DOVI';
	if (subType.indexOf('DOVIPROFILE7') === 0) return 'DOVIWithEL';
	return 'DolbyVision';
};

// The format under the Dolby Vision, named after DOVIWith in the range type. A profile 7 enhancement
// layer sits on HDR10 unless HDR10+ is named with it, and bare Dolby Vision has nothing under it.
export const baseLayerLabel = (videoStream) => {
	const match = normalizeToken(videoRangeTypeOf(videoStream)).match(/^DOVIWITH(?:EL)?(.*)$/);
	if (!match) return null;
	return videoRangeLabel({VideoRangeType: match[1] || 'HDR10'});
};

// The digits after DoviProfile in Emby's sub type, such as 81.
const embyDolbyVisionSubType = (videoStream) => (/doviprofile(\d+)/i.exec(videoStream.ExtendedVideoSubType || '') || [])[1] || '';

// Jellyfin, Silo and Plex give the profile in DvProfile. Emby's sub type starts with it, except for
// profile 10 (DoviProfile10x).
export const dolbyVisionProfile = (videoStream) => {
	if (videoStream.DvProfile > 0) return Number(videoStream.DvProfile);
	const digits = embyDolbyVisionSubType(videoStream);
	if (!digits) return null;
	return digits[0] === '1' ? 10 : Number(digits[0]) || null;
};

// The layer under the Dolby Vision, from the name after DOVIWith in the range type or from Emby's
// sub type. Null for an SDR layer or none at all.
const dolbyVisionFallback = (range, videoStream) => {
	const named = /^DOVIWITH(?:EL)?(.*)$/.exec(range);
	if (named) {
		if (!named[1]) return 'HDR10';
		const label = videoRangeLabel({VideoRangeType: named[1]});
		return label === 'SDR' ? null : label;
	}
	const subType = embyDolbyVisionSubType(videoStream);
	if (subType === '61' || subType === '81' || subType[0] === '7') return 'HDR10';
	return subType === '84' ? 'HLG' : null;
};

// The details screen's range badges: Dolby Vision with its profile when the server gives one (DV P8),
// then the layer a display without Dolby Vision falls back to. Dolby Vision the server calls invalid
// reads as the VideoRange the picture has, and a stream with no range field has no badge.
export const videoRangeBadges = (videoStream) => {
	const range = videoStream ? rangeToken(videoStream) : '';
	if (!range) return [];
	if (range === 'DOVIINVALID') return [videoStream.VideoRange === 'HDR' ? 'HDR' : 'SDR'];
	if (range.indexOf('DOVI') === -1 && range.indexOf('DOLBYVISION') === -1) return [videoRangeLabel(videoStream)];
	const profile = dolbyVisionProfile(videoStream);
	const fallback = dolbyVisionFallback(range, videoStream);
	return [profile ? `DV P${profile}` : 'DV'].concat(fallback ? [fallback] : []);
};

const findVideoStream = (mediaSource) =>
	(mediaSource?.MediaStreams || []).find((s) => s.Type === 'Video') || null;

const VIDEO_CODEC_ALIASES = {h265: 'hevc', avc: 'h264', dvhe: 'hevc', dvh1: 'hevc'};
const sameVideoCodec = (a, b) => (VIDEO_CODEC_ALIASES[a] || a) === (VIDEO_CODEC_ALIASES[b] || b);

// Reasons that make Jellyfin or Emby re-encode video even when the source codec is listed on the url.
// A container bitrate limit isn't one: converting only the audio can bring the total under it, so
// the video's own VideoBitrate on the url decides that case below.
const VIDEO_TRANSCODE_REASONS = [
	'videocodecnotsupported', 'videoprofilenotsupported', 'videolevelnotsupported', 'videoresolutionnotsupported',
	'videobitdepthnotsupported', 'videoframeratenotsupported', 'refframesnotsupported', 'anamorphicvideonotsupported',
	'interlacedvideonotsupported', 'videocodectagnotsupported', 'videorangetypenotsupported', 'videorangenotsupported',
	'videobitratenotsupported', 'videobitrateexceedslimit', 'unknownvideostreaminfo', 'subtitlecodecnotsupported'
];

const transcodeParams = (url) => {
	const params = {};
	const query = String(url || '').split('?')[1];
	(query ? query.split('&') : []).forEach((part) => {
		const eq = part.indexOf('=');
		if (eq < 1) return;
		const name = part.slice(0, eq).toLowerCase();
		const value = part.slice(eq + 1);
		try {
			params[name] = decodeURIComponent(value.replace(/\+/g, ' '));
		} catch {
			params[name] = value;
		}
	});
	return params;
};

const transcodeReasonsOf = (mediaSource, params) => {
	const out = [];
	const add = (value) => {
		const items = Array.isArray(value) ? value : String(value || '').split(',');
		items.forEach((entry) => {
			const token = String(entry).trim().toLowerCase();
			if (token) out.push(token);
		});
	};
	add(params.transcodereasons);
	add(mediaSource.TranscodeReasons);
	add(mediaSource.TranscodingReasons);
	return out;
};

// Jellyfin and Emby report PlayMethod Transcode even when only audio is re-encoded and the video
// stream is copied untouched; Plex carries its per-stream decision on IsVideoDirect.
export const isVideoCopiedTranscode = (mediaSource) => {
	if (!mediaSource) return false;
	if (typeof mediaSource.IsVideoDirect === 'boolean') return mediaSource.IsVideoDirect;
	if (!mediaSource.TranscodingUrl) return false;
	const videoStream = findVideoStream(mediaSource);
	if (!videoStream?.Codec) return false;
	const params = transcodeParams(mediaSource.TranscodingUrl);
	if (String(params.allowvideostreamcopy || '').toLowerCase() === 'false') return false;
	const allowed = String(params.videocodec || '').toLowerCase().split(',').map((c) => c.trim()).filter(Boolean);
	if (!allowed.length) return false;
	const sourceCodec = videoStream.Codec.toLowerCase();
	if (!allowed.some((codec) => codec === 'copy' || sameVideoCodec(codec, sourceCodec))) return false;
	const reasons = transcodeReasonsOf(mediaSource, params);
	if (reasons.some((reason) => VIDEO_TRANSCODE_REASONS.indexOf(reason) !== -1)) return false;
	// Jellyfin leaves SubtitleMethod=Encode on urls that burn nothing, so it only counts with a track index.
	if (String(params.subtitlemethod || '').toLowerCase() === 'encode' && parseInt(params.subtitlestreamindex, 10) >= 0) {
		return false;
	}
	const videoBitrate = parseInt(params.videobitrate, 10) || 0;
	if (videoBitrate > 0 && videoStream.BitRate > videoBitrate) return false;
	const maxWidth = parseInt(params.maxwidth, 10) || 0;
	const maxHeight = parseInt(params.maxheight, 10) || 0;
	if ((maxWidth > 0 && videoStream.Width > maxWidth) || (maxHeight > 0 && videoStream.Height > maxHeight)) return false;
	return true;
};

// What reaches the screen, not what sits on disk. A video transcode drops the HDR metadata,
// so an HDR source arrives as SDR and wants the SDR style, while an audio-only remux keeps HDR.
export const isHdrOutput = (mediaSource, isTranscoding) => {
	if (isTranscoding && !isVideoCopiedTranscode(mediaSource)) return false;
	return isHdrVideoStream(findVideoStream(mediaSource));
};
