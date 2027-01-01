import * as jellyfinApi from './jellyfinApi';
import {getDeviceProfile, getDeviceCapabilities} from './deviceProfile';
import {getPlayMethod, getMimeType, isAudioStreamPlayable, isVideoAudioPlayable, canRenderEmbeddedPgsInBand, rendersSubtitleInHost} from './video';
import {getFromStorage} from './storage';
import {siloServerKey} from './siloSession';
import {selectCompatibleAlternateAudio} from '../utils/alternateAudio';
import {serverLogger} from './serverLogger';
import {TEXT_SUBTITLE_CODECS, isAssSubtitleCodec, isPgsSubtitleCodec, isBurnInSubtitleCodec, isInBandSubtitleTrack, isEmbedDeliveredText, isMatroskaContainer} from '../utils/subtitleCodecs';
import {applyProfileTuning, preferMpegTsHlsForLive, transcodableAudioCodecOf, transcodesAudioCodec} from '../utils/deviceProfileTuning';
import {findNextInSeason, findNextSeason, firstPlayableEpisode} from '../utils/nextEpisode';
import {isVideoCopiedTranscode, videoRangeTypeOf} from '../utils/videoRange';
import {getVolumeState, lastVolumeState} from './systemVolume';
import {loadShellBridge} from './shellBridge';
import {linkBitrate} from './linkBitrate';
import {canRetryWithoutMediaSourceId, isStreamlessStaticSource, isUnprobedPlaceholder, probedSources} from '../utils/placeholderSource';
import {withPlexToken} from '../utils/plexUrls';
import {parseSubtitleText} from '../utils/subtitleText';
import {corsFreeFetch} from './secureFetch';
import {isTizen, isVega} from '../platform';
import {siloEndedOnServer} from './siloPlayback';
import {growingEmbyRecordingHls} from '../utils/growingRecording';

export const PlayMethod = {
	DirectPlay: 'DirectPlay',
	DirectStream: 'DirectStream',
	Transcode: 'Transcode'
};

const isPlexCreds = (creds) => (creds?.serverType || jellyfinApi.getServerType()) === 'plex';
const isEmbyCreds = (creds) => (creds?.serverType || jellyfinApi.getServerType()) === 'emby';
const isSiloCreds = (creds) => (creds?.serverType || jellyfinApi.getServerType()) === 'silo';
const reportsLiveStream = (creds) => ['jellyfin', 'emby'].includes(creds?.serverType || jellyfinApi.getServerType());
// Plex and Silo hand subtitles out as files at their own addresses, which are parsed here.
const servesSidecars = (creds) => isPlexCreds(creds) || isSiloCreds(creds);

const isHlsTranscode = (url, mediaSource, serverType) => url.includes('/master.m3u8') || url.includes('TranscodingProtocol=hls') ||
	(serverType === 'plex' && mediaSource.TranscodingSubProtocol === 'hls');

// An AV1 source the set refused must not be copied into a transcode profile again: the server would
// copy the same AV1 into fMP4 HLS instead of encoding the video, which is what failed.
const hasAv1Video = (mediaSource) =>
	(mediaSource?.MediaStreams || []).some((s) => s?.Type === 'Video' && ['av1', 'av01'].includes(String(s?.Codec || '').toLowerCase()));

const withoutAv1Transcode = (profiles) => profiles?.map((profile) => {
	if (typeof profile?.VideoCodec !== 'string') return profile;
	const codecs = profile.VideoCodec.split(',').map((codec) => codec.trim()).filter(Boolean);
	const kept = codecs.filter((codec) => !['av1', 'av01'].includes(codec.toLowerCase()));
	if (kept.length === codecs.length) return profile;
	return kept.length ? {...profile, VideoCodec: kept.join(',')} : null;
}).filter(Boolean);

// Plex can't take a track out of a file, so on Plex a track the TV can't read from the file it plays only shows burned
// into a transcode. Tizen's player reads every embedded track itself except dvd and dvb bitmaps, and PGS with its
// rendering turned off is burned in too.
const plexReadsFromFile = (stream, source, pgsOff = false) => {
	const codec = stream.Codec?.toLowerCase();
	if (stream.IsExternal) return true;
	if (pgsOff && isPgsSubtitleCodec(codec)) return false;
	return (isTizen() && !isBurnInSubtitleCodec(codec)) || rendersSubtitleInHost(codec, true, source) ||
		isInBandSubtitleTrack(codec, {container: source?.Container, canStreamInBand: canRenderEmbeddedPgsInBand()});
};

const findSubtitleStreamByIndex = (index, ...streamSets) => {
	if (index == null || index < 0) return null;
	for (const streams of streamSets) {
		if (!Array.isArray(streams)) continue;
		const found = streams.find(s => s.Type === 'Subtitle' && s.Index === index);
		if (found) return found;
	}
	return null;
};

let currentSession = null;
let progressInterval = null;

// An admin ending a Silo session from the dashboard closes the player. From then until the player that played the
// item closes, or a minute passes, the item is held: no reopen, fallback, retry or Next starts it again in a new
// session. Held per item, so a close that never finishes holds nothing else back.
const ENDED_HOLD_MS = 60000;
const endedOnServer = new Map();
// Bumped when the player closes, so a stop or replan sent before then that hears the end afterwards holds nothing.
let endedHoldGeneration = 0;
const endedListeners = new Set();
// A stop on its way can find the admin's end before anything else does, so a start of the same item waits for it.
const stopsOnTheirWay = new Map();
const STOP_WAIT_MS = 5000;

export const isEndedOnServer = (err) => err?.siloRefused === true && err.reason === 'playback_session_ended';

const heldEndedOnServer = (itemId) => {
	const at = endedOnServer.get(itemId);
	if (at != null && Date.now() - at < ENDED_HOLD_MS) return true;
	endedOnServer.delete(itemId);
	return false;
};

const tellEndedOnServer = (itemId, reason = null) => endedListeners.forEach((listener) => listener(itemId, reason));

const holdEndedOnServer = (itemId, generation) => {
	if (generation !== endedHoldGeneration) return false;
	endedOnServer.set(itemId, Date.now());
	return true;
};

// Waits a few seconds at most for a stop of the item that's on its way. How that stop went is its own business.
const stopOnItsWay = (itemId) => {
	const stopping = stopsOnTheirWay.get(itemId);
	if (!stopping) return null;
	let timer;
	return Promise.race([
		stopping.catch(() => null),
		new Promise((resolve) => {
			timer = setTimeout(resolve, STOP_WAIT_MS);
		})
	]).finally(() => clearTimeout(timer));
};

// `generation` is the one from when the request went out, so a reply that comes back after its player closed
// holds nothing.
const heardEndedOnServer = (err, generation = endedHoldGeneration) => {
	if (isEndedOnServer(err) && holdEndedOnServer(err.itemId, generation)) tellEndedOnServer(err.itemId);
};

// `listener(itemId, reason)` hears each time the end of an item's session reaches the app (the player acts on the
// first). `reason` is an admin's, when Silo's playback control lane said why.
// Returns the unsubscribe.
export const onEndedOnServer = (listener) => {
	endedListeners.add(listener);
	return () => endedListeners.delete(listener);
};

// The player closed: what it held can be played again.
export const releaseEndedOnServer = () => {
	endedHoldGeneration++;
	endedOnServer.clear();
};

const apiForSession = (session) => (session.serverCredentials
	? jellyfinApi.createApiForServer(
		session.serverCredentials.serverUrl,
		session.serverCredentials.accessToken,
		session.serverCredentials.userId,
		session.serverCredentials.serverType
	)
	: jellyfinApi.api);

// Every PlaybackInfo opens a live channel again and the server counts each open
// as a viewer, so a session gives its stream back once and only once, whether
// it ends in a stop or is replaced by a fresh PlaybackInfo.
const closeLiveStreamOnce = async (session) => {
	if (!session.liveStreamId || session.liveStreamClosed) return;
	session.liveStreamClosed = true;
	try {
		await apiForSession(session).closeLiveStream(session.liveStreamId);
	} catch (closeErr) {
		console.warn('[playback] Failed to close live stream:', closeErr.message);
	}
};

// Jellyfin lets go of the stream a session last reported when the app's socket closes, and Emby once
// the session goes quiet, which covers an app that's killed. Each report replaces the one before, so
// they all name it. Once the start has, the stop is what releases it, and a close as well would count
// out another viewer.
const reportedLiveStream = (session) => (session.liveStreamReported && !session.liveStreamClosed
	? {LiveStreamId: session.liveStreamId}
	: null);

// Plex keeps a replaced play session listed as playing, with its transcoder running, until it's told the session ended,
// so it's stopped where it last reported.
const endReplacedPlexSession = (previous, next) => {
	if (!isPlexCreds(previous.serverCredentials)) return;
	if (!previous.playSessionId || previous.playSessionId === next.playSessionId) return;
	const api = apiForSession(previous);
	const position = previous.positionTicks ?? previous.startPositionTicks ?? 0;
	api.reportPlaybackStopped({ItemId: previous.itemId, PlaySessionId: previous.playSessionId, PositionTicks: position}).catch(() => {});
	api.stopActiveEncodings(previous.playSessionId).catch(() => {});
};

// A session dropped for a fresh one closes its stream only after the fresh one
// is back, even when both carry the same id, since closing first leaves a
// shared stream with no viewers and makes it reconnect to its source.
const replaceSession = (session) => {
	const previous = currentSession;
	// A concurrent request can carry a snapshot from before a refusal was recorded, so keep it on the item's session.
	if (previous && previous !== session && previous.itemId === session.itemId) {
		if (previous.av1Refused) session.av1Refused = true;
		if (previous.videoCopyRefused) session.videoCopyRefused = true;
	}
	currentSession = session;
	if (previous && previous !== session) {
		// The server still has the stream down as reported, so the new session's stop has to name it even
		// if it ends before its own start.
		if (previous.liveStreamId === session.liveStreamId && reportedLiveStream(previous)) session.liveStreamReported = true;
		closeLiveStreamOnce(previous);
		endReplacedPlexSession(previous, session);
	}
};

const DEFAULT_PASSTHROUGH_SETTINGS = {
	passthroughEnabled: true,
	ac3Passthrough: true,
	eac3Passthrough: true,
	dtsPassthrough: true,
	dtshdPassthrough: true,
	truehdPassthrough: true
};

// Which of the three passthrough modes applies. Settings saved before the mode
// picker existed keep their old meaning: a disabled master toggle reads as
// disabled, an individually turned off codec reads as manual.
const resolvePassthroughMode = (stored) => {
	const mode = stored.audioPassthroughMode;
	if (mode === 'auto' || mode === 'manual' || mode === 'disabled') return mode;
	if (stored.passthroughEnabled === false) return 'disabled';
	const codecKeys = ['ac3Passthrough', 'eac3Passthrough', 'dtsPassthrough', 'dtshdPassthrough', 'truehdPassthrough'];
	if (codecKeys.some((key) => stored[key] === false)) return 'manual';
	return 'auto';
};

const getPlaybackAudioSettings = async (options = {}, preloadedSettings = null) => {
	if (options.passthroughSettings) {
		return {...DEFAULT_PASSTHROUGH_SETTINGS, ...options.passthroughSettings};
	}

	const stored = preloadedSettings || (await getFromStorage('settings')) || {};
	const mode = resolvePassthroughMode(stored);
	// Downmixing decodes everything to two channels, so nothing may bitstream.
	const off = mode === 'disabled' || stored.downmixToStereo === true;
	// Auto claims every codec and lets the detected device capabilities decide,
	// manual honors the per codec toggles the way this app always has.
	const claim = (optionValue, storedValue, fallback) => {
		if (off) return false;
		if (mode === 'auto') return true;
		return optionValue ?? storedValue ?? fallback;
	};
	return {
		passthroughEnabled: !off,
		ac3Passthrough: claim(options.ac3Passthrough, stored.ac3Passthrough, DEFAULT_PASSTHROUGH_SETTINGS.ac3Passthrough),
		eac3Passthrough: claim(options.eac3Passthrough, stored.eac3Passthrough, DEFAULT_PASSTHROUGH_SETTINGS.eac3Passthrough),
		dtsPassthrough: claim(options.dtsPassthrough, stored.dtsPassthrough, DEFAULT_PASSTHROUGH_SETTINGS.dtsPassthrough),
		dtshdPassthrough: claim(options.dtshdPassthrough, stored.dtshdPassthrough, DEFAULT_PASSTHROUGH_SETTINGS.dtshdPassthrough),
		truehdPassthrough: claim(options.truehdPassthrough, stored.truehdPassthrough, DEFAULT_PASSTHROUGH_SETTINGS.truehdPassthrough)
	};
};

const getApiForItem = (item) => {
	if (item?._serverUrl && item?._serverAccessToken && item?._serverUserId) {
		return jellyfinApi.createApiForServer(item._serverUrl, item._serverAccessToken, item._serverUserId, item._serverType || 'jellyfin');
	}
	return jellyfinApi.api;
};

const getServerCredentials = (item) => {
	if (item?._serverUrl && item?._serverAccessToken) {
		return {
			serverUrl: item._serverUrl,
			accessToken: item._serverAccessToken,
			userId: item._serverUserId,
			serverType: item._serverType || 'jellyfin'
		};
	}
	return null;
};

// Rebuilds the item shape carrying the current session's server, so a reload mid playback
// negotiates against that server rather than the default one.
const currentSessionItem = () => {
	const creds = currentSession?.serverCredentials;
	if (!creds) return undefined;
	return {
		_serverUrl: creds.serverUrl,
		_serverAccessToken: creds.accessToken,
		_serverUserId: creds.userId,
		_serverType: creds.serverType
	};
};

const selectMediaSource = (mediaSources, capabilities, options, passthroughSettings = DEFAULT_PASSTHROUGH_SETTINGS) => {
	if (options.mediaSourceId) {
		const source = mediaSources.find(s => s.Id === options.mediaSourceId);
		if (source) return source;
	}

	const scored = mediaSources.map(source => {
		let score = 0;
		const playMethodResult = getPlayMethod(source, capabilities, options, passthroughSettings);

		if (playMethodResult === PlayMethod.DirectPlay) score += 1000;
		else if (playMethodResult === PlayMethod.DirectStream) score += 500;

		if (source.SupportsDirectPlay) score += 200;
		if (source.SupportsDirectStream) score += 100;

		const videoStream = source.MediaStreams?.find(s => s.Type === 'Video');
		if (videoStream) {
			if (videoStream.Width >= 3840) score += 20;
			else if (videoStream.Width >= 1920) score += 15;
			else if (videoStream.Width >= 1280) score += 10;
		}

		const videoRangeType = videoRangeTypeOf(videoStream);
		if (videoRangeType) {
			const rangeType = videoRangeType.toUpperCase();
			if (rangeType.includes('DOLBY') && capabilities.dolbyVision) score += 10;
			else if (rangeType.includes('HDR') && capabilities.hdr10) score += 5;
		}

		// Scores the best compatible audio stream, not just the first one.
		const sourceAudioStreams = source.MediaStreams?.filter(s => s.Type === 'Audio') || [];
		const compatibleAudio = sourceAudioStreams.filter(s => isAudioStreamPlayable(s, capabilities, passthroughSettings));
		if (compatibleAudio.length > 0) {
			const bestAudio = compatibleAudio.reduce((best, s) => {
				let trackScore = 0;
				if (s.Codec === 'truehd' && capabilities.truehd) trackScore = 15;
				else if (s.Codec === 'eac3') trackScore = 10;
				else if (s.Codec === 'ac3') trackScore = 8;
				else if (s.Channels >= 6) trackScore = 5;
				else trackScore = 3;
				return trackScore > best.score ? {stream: s, score: trackScore} : best;
			}, {stream: null, score: 0});
			score += bestAudio.score;
		} else if (sourceAudioStreams.length > 0) {
			score -= 10;
		}

		return {source, score, playMethod: playMethodResult};
	});

	scored.sort((a, b) => b.score - a.score);
	return scored[0].source;
};

const determinePlayMethod = (mediaSource, capabilities, options = {}, passthroughSettings = DEFAULT_PASSTHROUGH_SETTINGS) => {
	if (options.forceDirectPlay) return PlayMethod.DirectPlay;

	const mediaStreams = mediaSource?.MediaStreams || [];
	const hasVideoStream = mediaStreams.some((s) => s.Type === 'Video');
	const audioStream = mediaStreams.find((s) => s.Type === 'Audio');
	if (audioStream && !hasVideoStream) {
		// A profile can name a container without naming its codecs, so the server
		// offers DirectPlay for things this device can't decode. DirectStream only
		// swaps the container, so neither is safe until the codec is checked.
		if (!isAudioStreamPlayable(audioStream, capabilities, passthroughSettings)) return PlayMethod.Transcode;
		if (mediaSource.SupportsDirectPlay) return PlayMethod.DirectPlay;
		if (mediaSource.SupportsDirectStream) return PlayMethod.DirectStream;
		return PlayMethod.Transcode;
	}

	const computedMethod = getPlayMethod(mediaSource, capabilities, options, passthroughSettings);

	if (computedMethod === PlayMethod.Transcode) return PlayMethod.Transcode;
	if (computedMethod === PlayMethod.DirectPlay && mediaSource.SupportsDirectPlay) return PlayMethod.DirectPlay;
	if (computedMethod === PlayMethod.DirectStream && mediaSource.SupportsDirectStream) return PlayMethod.DirectStream;
	if (mediaSource.SupportsDirectStream) return PlayMethod.DirectStream;
	return PlayMethod.Transcode;
};

const buildPlaybackUrl = (itemId, mediaSource, playSessionId, playMethod, credentials = null, isAudio = false, options = {}) => {
	const serverUrl = credentials?.serverUrl || jellyfinApi.getServerUrl();
	const apiKey = credentials?.accessToken || jellyfinApi.getApiKey();
	const deviceId = jellyfinApi.getDeviceId();
	const container = (mediaSource.Container || '').toLowerCase();
	const streamType = isAudio ? 'Audio' : 'Videos';
	const serverType = options.serverType || credentials?.serverType || jellyfinApi.getServerType();

	if (playMethod !== PlayMethod.Transcode && growingEmbyRecordingHls(options.item, mediaSource, serverType)) {
		return `${serverUrl}/LiveTv/LiveRecordings/${encodeURIComponent(mediaSource.Id)}/hls/master.m3u8?${jellyfinApi.getTokenParam(serverType)}=${encodeURIComponent(apiKey)}`;
	}

	// A Plex file plays from its own part address.
	if (playMethod === PlayMethod.DirectPlay && serverType === 'plex') {
		return withPlexToken(`${serverUrl}${mediaSource.Path}`, apiKey);
	}

	if (playMethod === PlayMethod.DirectPlay) {
		// Older browsers have no URLSearchParams, so the query is built by hand.
		const queryParts = [
			'Static=true',
			'mediaSourceId=' + encodeURIComponent(mediaSource.Id),
			'deviceId=' + encodeURIComponent(deviceId),
			jellyfinApi.getTokenParam(serverType) + '=' + encodeURIComponent(apiKey)
		];
		if (mediaSource.ETag) {
			queryParts.push('Tag=' + encodeURIComponent(mediaSource.ETag));
		}
		if (mediaSource.LiveStreamId) {
			queryParts.push('LiveStreamId=' + encodeURIComponent(mediaSource.LiveStreamId));
		}
		// Emby's DirectPlay endpoint has no container extension, and Jellyfin uses it to detect the MIME type.
		const streamPath = serverType === 'emby'
			? `${serverUrl}/${streamType}/${itemId}/stream`
			: `${serverUrl}/${streamType}/${itemId}/stream.${container}`;
		return `${streamPath}?${queryParts.join('&')}`;
	}

	if (playMethod === PlayMethod.DirectStream) {
		if (mediaSource.DirectStreamUrl) {
			const url = mediaSource.DirectStreamUrl.startsWith('http')
				? mediaSource.DirectStreamUrl
				: `${serverUrl}${mediaSource.DirectStreamUrl}`;
			return /api_?key=/i.test(url) ? url : `${url}&${jellyfinApi.getTokenParam(serverType)}=${apiKey}`;
		}
	}

	if (mediaSource.TranscodingUrl) {
		let transcodeUrl = mediaSource.TranscodingUrl;

		transcodeUrl = transcodeUrl.replace(/\?&/g, '?').replace(/&&/g, '&');

		if (options.stereoUpmixEnabled) {
			transcodeUrl += (transcodeUrl.includes('?') ? '&' : '?') + 'upmix=true';
		}

		// A video already in progress gets a segmented stream back, so it doesn't need a start time.
		transcodeUrl = transcodeUrl.replace(/([?&])StartTimeTicks=[^&]*&?/i, '$1').replace(/[?&]$/, '');

		const url = transcodeUrl.startsWith('http')
			? transcodeUrl
			: `${serverUrl}${transcodeUrl}`;
		if (serverType === 'plex') return url.startsWith(serverUrl) ? withPlexToken(url, apiKey) : url;
		return /api_?key=/i.test(url) ? url : `${url}&${jellyfinApi.getTokenParam(serverType)}=${apiKey}`;
	}

	throw new Error('No playback URL available');
};

const extractAudioStreams = (mediaSource) => {
	if (!mediaSource.MediaStreams) return [];
	return mediaSource.MediaStreams
		.filter(s => s.Type === 'Audio')
		.map(s => ({
			index: s.Index,
			codec: s.Codec,
			language: s.Language || 'Unknown',
			displayTitle: s.DisplayTitle || s.Title || s.Language,
			profile: s.Profile,
			title: s.Title,
			channels: s.Channels,
			channelLayout: s.ChannelLayout,
			bitRate: s.BitRate,
			sampleRate: s.SampleRate,
			isDefault: s.IsDefault,
			isOriginal: s.IsOriginal === true,
			isForced: s.IsForced,
			isAudioDescription: s.IsAudioDescription
		}));
};

const extractSubtitleStreams = (mediaSource, itemId = null, creds = null, assBurnsIn = false, streamUrl = null, playMethod = null, pgsOff = false, readTextInBand = false) => {
	if (!mediaSource.MediaStreams) return [];
	const serverUrl = creds?.serverUrl || jellyfinApi.getServerUrl();
	const apiKey = creds?.accessToken || jellyfinApi.getApiKey();
	const tokenParam = jellyfinApi.getTokenParam(creds?.serverType);
	const isPlex = isPlexCreds(creds);
	let embeddedOrdinal = 0;
	const directPlay = playMethod === PlayMethod.DirectPlay;

	return mediaSource.MediaStreams
		.filter(s => s.Type === 'Subtitle')
		.map(s => {
			const codec = s.Codec?.toLowerCase();
			const isTextBased = TEXT_SUBTITLE_CODECS.includes(codec);
			const isImageBased = isPgsSubtitleCodec(codec);
			// Position among the container's own subtitle tracks, which is what maps this
			// stream onto a Matroska track number. External sidecars sit outside the file.
			const inBandOrdinal = s.IsExternal ? -1 : embeddedOrdinal++;
			// Taking PGS out of the file the player is already streaming beats asking the
			// server for a sidecar: the sidecar request makes Jellyfin read the whole
			// source with ffmpeg first, which on a large remux is minutes of delay and a
			// second full pass over the media.
			const inBand = streamUrl && isInBandSubtitleTrack(codec, {
				isExternal: s.IsExternal,
				container: mediaSource.Container,
				canStreamInBand: playMethod === PlayMethod.DirectPlay && canRenderEmbeddedPgsInBand()
			}) ? {streamUrl, ordinal: inBandOrdinal} : null;
			const inBandText = readTextInBand && directPlay && streamUrl && isMatroskaContainer(mediaSource.Container) && isEmbedDeliveredText(s) ?
				{streamUrl, ordinal: inBandOrdinal, language: s.Language} : null;
			let deliveryUrl = null;
			if (s.DeliveryUrl) {
				deliveryUrl = s.IsExternalUrl ? s.DeliveryUrl : `${serverUrl}${s.DeliveryUrl}`;
				// Emby hands out a .pgssub address that answers with an empty file. As .sup the track is whole.
				if (isImageBased && isEmbyCreds(creds)) deliveryUrl = deliveryUrl.replace('/Stream.pgssub', '/Stream.sup');
			} else if (isImageBased && itemId && !s.IsExternal && !isPlex) {
				deliveryUrl = `${serverUrl}/Videos/${itemId}/${mediaSource.Id}/Subtitles/${s.Index}/0/Stream.sup?${tokenParam}=${apiKey}`;
			}
			// Encode is the server saying the only way it can deliver this track is
			// baked into the video, which is what a format left off the profile gets.
			// A platform player that draws these bitmaps itself needs the file as it is,
			// since a transcode carries no subtitle tracks.
			const bitmapOnly = isBurnInSubtitleCodec(codec);
			const inFile = !s.IsExternal && directPlay;
			const hostRendered = rendersSubtitleInHost(codec, inFile, directPlay ? mediaSource : null);
			// Plex can't decode a track it lists as codec none, so it never burns one in.
			const plexBurns = isPlex && !s.IsExternal && codec !== 'none' &&
				(playMethod !== PlayMethod.DirectPlay || !plexReadsFromFile(s, mediaSource, pgsOff));
			// Silo's plan only marks the track it burns in, so one picked with PGS rendering off has to ask for it.
			const siloBurns = isSiloCreds(creds) && isImageBased && pgsOff;
			const isBurnIn = (bitmapOnly && !hostRendered) || s.DeliveryMethod === 'Encode' ||
				(assBurnsIn && isAssSubtitleCodec(codec)) || plexBurns || siloBurns;
			return {
				index: s.Index,
				codec: s.Codec,
				language: s.Language || 'Unknown',
				displayTitle: s.DisplayTitle || s.Title || s.Language,
				isExternal: s.IsExternal,
				isForced: s.IsForced,
				isDefault: s.IsDefault,
				isHearingImpaired: s.IsHearingImpaired,
				isTextBased,
				// With direct play turned off the server burns ASS in, so the client
				// renderer must stay out of the way.
				isAss: !assBurnsIn && isAssSubtitleCodec(codec),
				isImageBased,
				isBurnIn,
				hostRendered,
				hostOrdinal: inFile ? inBandOrdinal : -1,
				// Bitmap tracks left in the container are AVPlay's to select. Text normally
				// comes over the API because the profile asks the server to extract it, but a
				// server that can't transcode can't extract either, and then the copy in the
				// container is the only one text has.
				isEmbeddedNative: !isBurnIn && !s.IsExternal && s.DeliveryMethod !== 'External' &&
					(isImageBased || (isTextBased && mediaSource.SupportsTranscoding === false)),
				inBand,
				inBandText,
				deliveryUrl: deliveryUrl,
				deliveryMethod: s.DeliveryMethod,
				syncKey: s.SiloSyncKey || null
			};
		});
};

const mapChapters = (chapters) => chapters.map((c, i) => ({
	index: i,
	name: c.Name || `Chapter ${i + 1}`,
	startPositionTicks: c.StartPositionTicks,
	imageTag: c.ImageTag
}));

const extractChapters = (mediaSource) => (mediaSource.Chapters ? mapChapters(mediaSource.Chapters) : []);

// Derives the max streaming bitrate from device capabilities, unless the platform names its own.
// LG's AV format docs give 100 Mbps for 8K, 50 Mbps for UHD on webOS 3 and 60 Mbps for UHD on webOS 4 and later.
const getAutoMaxBitrate = (capabilities) => {
	if (capabilities.autoMaxBitrate) return capabilities.autoMaxBitrate;
	if (capabilities.uhd8K) return 100_000_000;
	if (capabilities.webosVersion === 3 && capabilities.uhd) return 50_000_000;
	if (capabilities.uhd) return 60_000_000;
	return 40_000_000;
};

// Where the platform asks for it, the automatic bitrate also stays under what the
// link to the server was measured to carry.
const autoMaxBitrate = async (capabilities, creds, canMeasure, api) => {
	const ceiling = getAutoMaxBitrate(capabilities);
	if (!capabilities.fitsBitrateToLink) return ceiling;
	const server = creds ? {
		serverUrl: creds.serverUrl,
		serverType: creds.serverType,
		authHeader: jellyfinApi.getAuthHeaderFor(creds.serverType, creds.accessToken)
	} : {
		serverUrl: jellyfinApi.getServerUrl(),
		serverType: jellyfinApi.getServerType(),
		authHeader: jellyfinApi.getAuthHeader()
	};
	if (server.serverType === 'plex') server.testFileUrl = () => api.getBitrateTestUrl();
	const measured = await linkBitrate(server, canMeasure).catch(() => null);
	return measured ? Math.min(ceiling, measured) : ceiling;
};

export const getPlaybackInfo = async (itemId, options = {}) => {
	const serverType = options.serverType || options.item?._serverType || jellyfinApi.getServerType();
	let storedSettings = (await getFromStorage('settings')) || {};
	// A track the player couldn't decode is converted for as long as the item plays.
	const refusedAudio = options.refusedAudio || (currentSession?.itemId === itemId ? currentSession.refusedAudio : null);
	const convertsAudio = !!refusedAudio && refusedAudio.index === options.audioStreamIndex;
	if (convertsAudio) {
		storedSettings = {
			...storedSettings,
			transcodeAudioCodecs: [...(storedSettings.transcodeAudioCodecs || []), transcodableAudioCodecOf(refusedAudio.codec)]
		};
	}
	const passthroughSettings = await getPlaybackAudioSettings(options, storedSettings);
	const embedTextSubtitles = storedSettings.webosEmbeddedTextSubtitles === true;
	const profileOptions = {...options, passthroughSettings, embedTextSubtitles};
	const capabilities = await getDeviceCapabilities(profileOptions);

	const api = options.item ? getApiForItem(options.item) : jellyfinApi.api;
	const creds = options.item ? getServerCredentials(options.item) : null;

	const isLiveTV = options.isLiveTV || options.item?.Type === 'TvChannel';

	let deviceProfile = applyProfileTuning(
		options.deviceProfile || await getDeviceProfile(serverType, profileOptions, api),
		storedSettings,
		capabilities,
		{isLiveTV}
	);
	if (isLiveTV && serverType === 'emby') deviceProfile = preferMpegTsHlsForLive(deviceProfile);

	// What the first request for an item allowed holds for every later one while
	// it plays, so a track switch, a reopen or a fallback never brings back what
	// Force Transcode or Prefer Transcoding turned off. A stop clears it with the
	// session. A fallback after the TV refused the direct routes turns them off
	// the same way.
	const playing = currentSession?.itemId === itemId ? currentSession : null;
	const directRefused = options.directRefused === true;
	const allowDirectPlay = !directRefused && (playing ? playing.allowDirectPlay : options.enableDirectPlay !== false);
	const allowDirectStream = !directRefused && (playing ? playing.allowDirectStream : options.enableDirectStream !== false);
	const enableDirectStream = allowDirectStream && options.enableDirectStream !== false;

	// The max bitrate is the user's own value, or it's worked out from the device. Silo only gets the user's value,
	// since it fits the stream to the link itself, and a ceiling below a file's bitrate would rule out a remux
	// (a Dolby Vision strip to HDR10 among them) for a tone-mapped transcode.
	const userMaxBitrate = options.maxBitrate > 0 ? options.maxBitrate : null;
	const autoBitrate = !userMaxBitrate && serverType !== 'silo';

	const requestedStartTime = isLiveTV ? 0 : (options.startPositionTicks || 0);
	const hasExplicitSubtitle = options.subtitleStreamIndex != null;
	const requestedSubtitleStreamIndex = hasExplicitSubtitle ? options.subtitleStreamIndex : -1;
	// PGS is drawn here with libpgs, so its index never goes to the server. A transcode would burn it in, which is
	// far too slow on large or 4K sources and times out behind a reverse proxy. dvd and dvb bitmaps have nothing here to draw them,
	// so their index goes through and the server burns them in, and so does PGS with its rendering turned off.
	const itemSources = options.item?.MediaSources;
	const chosenSource = itemSources?.find((s) => s.Id === options.mediaSourceId);
	const requestedSubStream = findSubtitleStreamByIndex(
		requestedSubtitleStreamIndex,
		options.mediaSource?.MediaStreams,
		chosenSource?.MediaStreams,
		options.item?.MediaStreams,
		currentSession?.mediaSource?.MediaStreams
	);
	// Plex can't hand a bitmap track out on its own, so it burns one in whenever the TV can't read it from the file.
	const subtitleIsPgs = serverType !== 'plex' && storedSettings.enablePgsRendering !== false &&
		!!requestedSubStream && isPgsSubtitleCodec(requestedSubStream.Codec);
	const subtitleStreamIndex = subtitleIsPgs ? -1 : requestedSubtitleStreamIndex;
	const knownSource = [options.mediaSource, chosenSource, itemSources?.[0], currentSession?.mediaSource].find((source) => source?.Container);
	const plexBurnsSubtitle = serverType === 'plex' && !options.forceDirectPlay && !!requestedSubStream && requestedSubStream.Codec !== 'none' &&
		!plexReadsFromFile(requestedSubStream, knownSource, storedSettings.enablePgsRendering === false);
	const enableDirectPlay = allowDirectPlay && options.enableDirectPlay !== false && !plexBurnsSubtitle && !convertsAudio;
	// Auto starts on the link's last measurement, so direct play never waits on a test. Only a start that has to
	// transcode, or a live one that can't be asked for again, measures first. The rest measure once the server
	// answers with a transcode, further down.
	const maxBitrate = userMaxBitrate || (autoBitrate
		? options.linkCappedBitrate || await autoMaxBitrate(capabilities, creds, !currentSession && (isLiveTV || !enableDirectPlay), api)
		: null);
	// When the user hasn't picked a subtitle, the index is left out so the server applies
	// their preferred subtitle language and SubtitleMode.
	const sentSubtitleStreamIndex = hasExplicitSubtitle ? subtitleStreamIndex : undefined;
	// Burning a subtitle in means encoding the video, and a transcoding profile that only offers
	// AV1 would ask for an AV1 encode most servers can't do, so it sits those requests out. It sits
	// out a fallback from AV1 the TV refused too, since the server would only copy that AV1 into it.
	// A refusal is only recorded for the rest of the item when the failed stream was that AV1 copy
	// remux, so an unrelated direct-route refusal doesn't disable a working AV1 transcode profile later.
	const av1Source = hasAv1Video(playing?.mediaSource) || hasAv1Video(chosenSource) || hasAv1Video(options.mediaSource);
	const refusedVideoCopy = directRefused && playing?.playMethod === PlayMethod.Transcode && !!playing?.mediaSource && isVideoCopiedTranscode(playing.mediaSource);
	const videoCopyRefused = options.allowVideoStreamCopy === false || refusedVideoCopy || playing?.videoCopyRefused === true;
	const refusedAv1Remux = refusedVideoCopy && av1Source;
	const av1Refused = options.av1Refused === true || playing?.av1Refused === true || refusedAv1Remux || (av1Source && directRefused);
	const av1RefusedForItem = options.av1Refused === true || playing?.av1Refused === true || refusedAv1Remux;
	const burnsSubtitle = requestedSubStream && subtitleStreamIndex >= 0 &&
		(isBurnInSubtitleCodec(requestedSubStream.Codec) || isPgsSubtitleCodec(requestedSubStream.Codec));
	if (av1Refused || burnsSubtitle) {
		deviceProfile = {...deviceProfile, TranscodingProfiles: withoutAv1Transcode(deviceProfile.TranscodingProfiles)};
	}
	if (serverType === 'silo') {
		// eslint-disable-next-line no-use-before-define
		return siloPlaybackResult({
			itemId, options, api, creds, deviceProfile, maxBitrate, capabilities, storedSettings, allowDirectPlay, allowDirectStream, refusedAudio, av1Refused: av1RefusedForItem, videoCopyRefused,
			startPositionTicks: requestedStartTime,
			subtitleStreamIndex: hasExplicitSubtitle ? requestedSubtitleStreamIndex : undefined,
			requestedSubtitleStreamIndex
		});
	}

	const copyOff = videoCopyRefused ? { AllowVideoStreamCopy: false } : null;
	const askPlaybackInfo = async (sourceId) => {
		const info = await api.getPlaybackInfo(itemId, {
			DeviceProfile: deviceProfile,
			StartTimeTicks: requestedStartTime,
			AutoOpenLiveStream: true,
			EnableDirectPlay: enableDirectPlay,
			EnableDirectStream: enableDirectStream,
			EnableTranscoding: options.enableTranscoding !== false,
			AudioStreamIndex: options.audioStreamIndex,
			SubtitleStreamIndex: sentSubtitleStreamIndex,
			MaxStreamingBitrate: maxBitrate,
			MediaSourceId: sourceId,
			...copyOff
		});
		if (info?.ErrorCode) throw new Error(`Playback error: ${info.ErrorCode}`);
		if (!info?.MediaSources?.length) throw new Error('No playable media source found');
		return info;
	};

	const isEmby = serverType === 'emby';
	let mediaSourceId = isEmby && isStreamlessStaticSource(options.item, options.mediaSourceId) ? undefined : options.mediaSourceId;
	let playbackInfo;
	try {
		playbackInfo = await askPlaybackInfo(mediaSourceId);
	} catch (err) {
		if (!canRetryWithoutMediaSourceId(options.item, mediaSourceId)) throw err;
		mediaSourceId = undefined;
		playbackInfo = await askPlaybackInfo();
	}

	// The same placeholder reached through an item that came without its sources. One with several
	// versions is left alone, since what comes back without the id would be its other versions.
	if (isEmby && mediaSourceId && (options.item?.MediaSources?.length || 0) <= 1 &&
			isUnprobedPlaceholder(playbackInfo.MediaSources.find((source) => source.Id === mediaSourceId) || playbackInfo.MediaSources[0])) {
		const retry = await askPlaybackInfo().catch(() => null);
		const probed = probedSources(retry);
		if (probed.length) {
			playbackInfo = {...retry, MediaSources: probed};
			mediaSourceId = undefined;
		}
	}
	options = {...options, mediaSourceId};

	const firstSource = playbackInfo.MediaSources[0];

	// Live TV skips media source selection and codec negotiation.
	/* eslint-disable no-shadow */
	if (isLiveTV) {
		const mediaSource = firstSource;
		const playMethod = mediaSource.TranscodingUrl
			? PlayMethod.Transcode
			: (mediaSource.SupportsDirectPlay ? PlayMethod.DirectPlay : PlayMethod.DirectStream);
		const url = buildPlaybackUrl(itemId, mediaSource, playbackInfo.PlaySessionId, playMethod, creds, false, options);
		const audioStreams = extractAudioStreams(mediaSource);
		const subtitleStreams = extractSubtitleStreams(mediaSource, itemId, creds, storedSettings.assDirectPlay === false, null, playMethod, storedSettings.enablePgsRendering === false, embedTextSubtitles);

		const stale = typeof options.isCurrent === 'function' && !options.isCurrent();
		if (!stale) replaceSession({
			itemId,
			playSessionId: playbackInfo.PlaySessionId,
			mediaSourceId: mediaSource.Id,
			liveStreamId: mediaSource.LiveStreamId || null,
			mediaSource,
			playMethod,
			startPositionTicks: 0,
			capabilities,
			audioStreamIndex: mediaSource.DefaultAudioStreamIndex,
			subtitleStreamIndex: requestedSubtitleStreamIndex,
			maxBitrate: options.maxBitrate,
			allowDirectPlay,
			allowDirectStream,
			refusedAudio,
			av1Refused: av1RefusedForItem,
			videoCopyRefused,
			serverCredentials: creds
		});
		if (stale && mediaSource.LiveStreamId) api.closeLiveStream(mediaSource.LiveStreamId).catch(() => {});

		let mimeType;
		if (playMethod === PlayMethod.Transcode) {
			if (isHlsTranscode(url, mediaSource, serverType)) {
				mimeType = 'application/x-mpegURL';
			} else if (url.includes('.ts') || mediaSource.TranscodingContainer === 'ts') {
				mimeType = 'video/mp2t';
			} else {
				mimeType = 'video/mp4';
			}
		} else {
			mimeType = getMimeType(mediaSource.Container);
		}

		return {
			url,
			playSessionId: playbackInfo.PlaySessionId,
			mediaSourceId: mediaSource.Id,
			mediaSource,
			playMethod,
			mimeType,
			isAudio: false,
			isLiveTV: true,
			runTimeTicks: 0,
			audioStreams,
			subtitleStreams,
			chapters: [],
			defaultAudioStreamIndex: mediaSource.DefaultAudioStreamIndex,
			selectedAudioStreamIndex: mediaSource.DefaultAudioStreamIndex,
			defaultSubtitleStreamIndex: mediaSource.DefaultSubtitleStreamIndex,
			startPositionTicks: 0
		};
	}
	/* eslint-enable no-shadow */

	let mediaSource = selectMediaSource(playbackInfo.MediaSources, capabilities, options, passthroughSettings);

	// Auto-select a compatible audio stream to avoid unnecessary transcoding. A codec the user
	// sends to the server for conversion counts as unplayable, since with no track named the
	// server can direct play it without ever checking the audio.
	let audioStreamIndex = options.audioStreamIndex;
	const inVideo = mediaSource.MediaStreams?.some((s) => s.Type === 'Video');
	const playableAudio = (s) => (inVideo ? isVideoAudioPlayable : isAudioStreamPlayable)(s, capabilities, passthroughSettings, mediaSource.Container || '')
		&& !transcodesAudioCodec(storedSettings, s?.Codec);
	if (audioStreamIndex == null && mediaSource.DefaultAudioStreamIndex != null) {
		const defaultAudioStream = mediaSource.MediaStreams?.find(
			s => s.Type === 'Audio' && s.Index === mediaSource.DefaultAudioStreamIndex
		);
		const defaultCodec = (defaultAudioStream?.Codec || '').toLowerCase();
		const defaultPlayable = playableAudio(defaultAudioStream);

		if (defaultAudioStream && !defaultPlayable) {
			// The default audio can't be played, but the file may carry a compatible
			// alternate in the same language (a TrueHD default with an E-AC3 second track).
			// That one keeps the video direct playing instead of transcoding, which just
			// hangs on Dolby Vision files on webOS.
			const altStream = selectCompatibleAlternateAudio(
				mediaSource.MediaStreams, defaultAudioStream, playableAudio);

			if (altStream) {
				// A swapped audio track is the first thing to check when a viewer
				// reports hearing the wrong one, so it goes in the diagnostic report.
				serverLogger.playback('Audio: default track unplayable, swapped to a compatible one', {
					defaultIndex: defaultAudioStream.Index,
					defaultCodec,
					selectedIndex: altStream.Index,
					selectedCodec: altStream.Codec,
					selectedTitle: altStream.DisplayTitle || altStream.Title
				});
				const altInfo = await api.getPlaybackInfo(itemId, {
					DeviceProfile: deviceProfile,
					StartTimeTicks: requestedStartTime,
					AutoOpenLiveStream: true,
					EnableDirectPlay: enableDirectPlay,
					EnableDirectStream: enableDirectStream,
					EnableTranscoding: options.enableTranscoding !== false,
					AudioStreamIndex: altStream.Index,
					SubtitleStreamIndex: sentSubtitleStreamIndex,
					MaxStreamingBitrate: maxBitrate,
					MediaSourceId: options.mediaSourceId || mediaSource.Id,
					...copyOff
				});
				if (altInfo.MediaSources?.length) {
					mediaSource = altInfo.MediaSources[0];
					audioStreamIndex = altStream.Index;
					playbackInfo = altInfo;
				}
			} else if (mediaSource.TranscodingUrl && isHlsTranscode(mediaSource.TranscodingUrl, mediaSource, serverType)) {
				// The server already declined direct play for this audio and offered an HLS
				// transcode (video copied, audio converted). Keep it: the forced re-request
				// below comes back as a progressive /stream URL, which webOS treats as ended
				// once it catches up with the growing file (~2s).
				serverLogger.playback('Audio: default track unplayable, using server-offered HLS transcode', {
					defaultIndex: defaultAudioStream.Index,
					defaultCodec
				});
				mediaSource.SupportsDirectPlay = false;
				mediaSource.SupportsDirectStream = false;
				audioStreamIndex = mediaSource.DefaultAudioStreamIndex;
			} else {
				// With no compatible alternate, a forced transcode remuxes just the audio.
				serverLogger.playback('Audio: default track unplayable, remuxing it on the server', {
					defaultIndex: defaultAudioStream.Index,
					defaultCodec
				});
				const retryInfo = await api.getPlaybackInfo(itemId, {
					DeviceProfile: deviceProfile,
					StartTimeTicks: requestedStartTime,
					AutoOpenLiveStream: true,
					EnableDirectPlay: false,
					EnableDirectStream: false,
					EnableTranscoding: true,
					AudioStreamIndex: mediaSource.DefaultAudioStreamIndex,
					SubtitleStreamIndex: sentSubtitleStreamIndex,
					MaxStreamingBitrate: maxBitrate,
					MediaSourceId: options.mediaSourceId || mediaSource.Id,
					...copyOff
				});
				if (retryInfo.MediaSources?.length) {
					mediaSource = retryInfo.MediaSources[0];
					audioStreamIndex = mediaSource.DefaultAudioStreamIndex;
					playbackInfo = retryInfo;
					mediaSource.SupportsDirectPlay = false;
					mediaSource.SupportsDirectStream = false;
				}
			}
		}
	}

	let playMethod = determinePlayMethod(mediaSource, capabilities, options, passthroughSettings);

	// A preferred subtitle the server picked on its own that turns out to be a bitmap track on a transcode
	// would be burned in, which is far too slow for a source the user never asked to re-encode. It's asked
	// again without it, so PGS still draws here from its .sup address. Plex can't hand out a bitmap track,
	// so there the burn stays.
	if (serverType !== 'plex' && !hasExplicitSubtitle && playMethod === PlayMethod.Transcode &&
			mediaSource.DefaultSubtitleStreamIndex != null && mediaSource.DefaultSubtitleStreamIndex >= 0) {
		const resolvedSub = findSubtitleStreamByIndex(mediaSource.DefaultSubtitleStreamIndex, mediaSource.MediaStreams);
		if (resolvedSub && (isPgsSubtitleCodec(resolvedSub.Codec) || isBurnInSubtitleCodec(resolvedSub.Codec))) {
			const noBurnInfo = await api.getPlaybackInfo(itemId, {
				DeviceProfile: deviceProfile,
				StartTimeTicks: requestedStartTime,
				AutoOpenLiveStream: true,
				EnableDirectPlay: enableDirectPlay,
				EnableDirectStream: enableDirectStream,
				EnableTranscoding: options.enableTranscoding !== false,
				AudioStreamIndex: audioStreamIndex,
				SubtitleStreamIndex: -1,
				MaxStreamingBitrate: maxBitrate,
				MediaSourceId: options.mediaSourceId || mediaSource.Id,
				...copyOff
			});
			if (noBurnInfo.MediaSources?.length) {
				mediaSource = noBurnInfo.MediaSources[0];
				// Keep the resolved index so the player still renders it client-side.
				mediaSource.DefaultSubtitleStreamIndex = resolvedSub.Index;
				playbackInfo = noBurnInfo;
				playMethod = determinePlayMethod(mediaSource, capabilities, options, passthroughSettings);
			}
		}
	}

	const videoStream = mediaSource.MediaStreams?.find(s => s.Type === 'Video');
	const videoRangeType = videoRangeTypeOf(videoStream);

	// A transcode the server gave no TranscodingUrl for is asked again with the direct routes off.
	if (playMethod === PlayMethod.Transcode && !mediaSource.TranscodingUrl) {
		playbackInfo = await api.getPlaybackInfo(itemId, {
			DeviceProfile: deviceProfile,
			StartTimeTicks: requestedStartTime,
			AutoOpenLiveStream: true,
			EnableDirectPlay: false,
			EnableDirectStream: false,
			EnableTranscoding: true,
			AudioStreamIndex: audioStreamIndex,
			SubtitleStreamIndex: sentSubtitleStreamIndex,
			MaxStreamingBitrate: maxBitrate,
			MediaSourceId: options.mediaSourceId,
			...copyOff
		});

		if (!playbackInfo.MediaSources?.length) {
			throw new Error('No playable media source found after forcing transcode');
		}

		mediaSource = playbackInfo.MediaSources[0];
		playMethod = PlayMethod.Transcode;
	}

	// An opened live stream is left as it is, since asking again would open a second one.
	if (autoBitrate && !options.linkCappedBitrate && playMethod === PlayMethod.Transcode && !mediaSource.LiveStreamId) {
		const measured = await autoMaxBitrate(capabilities, creds, !currentSession, api);
		if (measured !== maxBitrate) return getPlaybackInfo(itemId, {...options, linkCappedBitrate: measured});
	}

	const itemAudio = options.item?.MediaType === 'Audio' || options.item?.Type === 'Audio';
	const hasVideoStream = (mediaSource.MediaStreams || []).some((s) => s.Type === 'Video');
	const hasAudioStream = (mediaSource.MediaStreams || []).some((s) => s.Type === 'Audio');
	const streamInferredAudio = hasAudioStream && !hasVideoStream;
	const isAudio = itemAudio || streamInferredAudio;
	const url = buildPlaybackUrl(itemId, mediaSource, playbackInfo.PlaySessionId, playMethod, creds, isAudio, options);

	const audioStreams = extractAudioStreams(mediaSource);
	const subtitleStreams = extractSubtitleStreams(mediaSource, itemId, creds, storedSettings.assDirectPlay === false, url, playMethod, storedSettings.enablePgsRendering === false, embedTextSubtitles);
	const chapters = extractChapters(mediaSource);

	// The TranscodeKillr plugin kills an audio-only remux after 10 seconds unless it's tagged as DirectStream.
	const audioOnlyRemux = playMethod === PlayMethod.Transcode && isVideoCopiedTranscode(mediaSource);
	const reportedPlayMethod = audioOnlyRemux ? PlayMethod.DirectStream : playMethod;

	const stale = typeof options.isCurrent === 'function' && !options.isCurrent();
	if (!stale) replaceSession({
		itemId,
		playSessionId: playbackInfo.PlaySessionId,
		mediaSourceId: mediaSource.Id,
		liveStreamId: mediaSource.LiveStreamId || null,
		mediaSource,
		playMethod,
		reportedPlayMethod,
		startPositionTicks: options.startPositionTicks || 0,
		capabilities,
		audioStreamIndex: audioStreamIndex ?? mediaSource.DefaultAudioStreamIndex,
		subtitleStreamIndex: requestedSubtitleStreamIndex,
		maxBitrate: options.maxBitrate,
		allowDirectPlay,
		allowDirectStream,
		refusedAudio,
		av1Refused: av1RefusedForItem,
		videoCopyRefused,
		serverCredentials: creds
	});

	let mimeType;
	if (playMethod === PlayMethod.Transcode) {
		if (isHlsTranscode(url, mediaSource, serverType)) {
			mimeType = 'application/x-mpegURL';
		} else if (url.includes('.ts') || mediaSource.TranscodingContainer === 'ts') {
			mimeType = 'video/mp2t';
		} else if (isAudio) {
			mimeType = getMimeType(mediaSource.TranscodingContainer || 'mp3');
		} else {
			mimeType = 'video/mp4';
		}
	} else {
		mimeType = url.includes('/LiveRecordings/') ? 'application/x-mpegURL' : getMimeType(mediaSource.Container);
	}

	// webOS's Starfish player needs a Dolby Vision codec hint in the MIME type to turn on its DV decoder.
	if (playMethod !== PlayMethod.Transcode && !isAudio && videoRangeType) {
		const rangeType = videoRangeType.toUpperCase();
		if (rangeType.includes('DOVI')) {
			const streamCodec = (videoStream.Codec || '').toLowerCase();
			let dvCodec;
			if (streamCodec === 'dvhe') {
				dvCodec = 'dvhe.05';
			} else if (streamCodec === 'dvh1') {
				dvCodec = 'dvh1.08';
			} else {
				dvCodec = rangeType === 'DOVI' ? 'dvhe.05' : 'dvh1.08';
			}
			mimeType = mimeType + '; codecs="' + dvCodec + '"';
		}
	}

	return {
		url,
		playSessionId: playbackInfo.PlaySessionId,
		mediaSourceId: mediaSource.Id,
		mediaSource,
		playMethod,
		mimeType,
		isAudio,
		runTimeTicks: mediaSource.RunTimeTicks,
		audioStreams,
		subtitleStreams,
		chapters,
		defaultAudioStreamIndex: mediaSource.DefaultAudioStreamIndex,
		selectedAudioStreamIndex: audioStreamIndex ?? mediaSource.DefaultAudioStreamIndex,
		defaultSubtitleStreamIndex: mediaSource.DefaultSubtitleStreamIndex,
		startPositionTicks: requestedStartTime
	};
};

// Silo decides how a title plays and answers with one plan, so none of the negotiation above applies: the plan's
// delivery is the play method and its address is the stream. Asked again while the title plays (another track, a
// quality, a seek a remux can't make), Silo replans the same session.
const siloPlaybackResult = async ({
	itemId, options, api, creds, deviceProfile, maxBitrate, capabilities, storedSettings, allowDirectPlay, allowDirectStream, refusedAudio, av1Refused, videoCopyRefused,
	startPositionTicks, subtitleStreamIndex, requestedSubtitleStreamIndex
}) => {
	const generation = endedHoldGeneration;
	const askedFrom = currentSession;
	const audioBefore = askedFrom?.audioStreamIndex;
	await stopOnItsWay(itemId);
	if (heldEndedOnServer(itemId)) {
		tellEndedOnServer(itemId);
		throw siloEndedOnServer(itemId);
	}
	let playbackInfo;
	try {
		playbackInfo = await api.getPlaybackInfo(itemId, {
			DeviceProfile: deviceProfile,
			StartTimeTicks: startPositionTicks,
			AudioStreamIndex: options.audioStreamIndex,
			SubtitleStreamIndex: subtitleStreamIndex,
			MaxStreamingBitrate: maxBitrate,
			MediaSourceId: options.mediaSourceId,
			PinVersion: options.pinVersion === true,
			// The original file failed here, or direct play is off for the whole item, and Silo is told so. Only
			// these count: an audio change isn't a failure, and Silo moves off the file itself when the track
			// asked for needs it.
			DirectPlayFailed: !allowDirectPlay || options.directPlayFailed === true,
			// The stream itself failed, whatever its delivery: a remux or transcode that errors is replaced too, and so
			// is one with a track the player can't decode. A refusal of the direct routes (Tizen's fallback) follows a
			// playback error as well.
			PlaybackFailed: options.directPlayFailed === true || options.directRefused === true,
			AudioNotNative: options.audioNotNative === true
		}, options.item);
	} catch (err) {
		heardEndedOnServer(err, generation);
		throw err;
	}
	const mediaSource = playbackInfo.MediaSources[0];
	// A stop that outlasted the wait above found the admin's end while this plan was on its way: the new session
	// is stopped again and the item stays turned away.
	if (heldEndedOnServer(itemId)) {
		if (currentSession?.playSessionId === playbackInfo.PlaySessionId) discardCurrentSession(); // eslint-disable-line no-use-before-define
		api.reportPlaybackStopped({
			ItemId: itemId,
			PlaySessionId: playbackInfo.PlaySessionId,
			MediaSourceId: mediaSource?.Id,
			PositionTicks: 0
		}).catch((e) => console.warn('[playback] Failed to stop the turned-away session:', e.message));
		tellEndedOnServer(itemId);
		throw siloEndedOnServer(itemId);
	}
	let playMethod = PlayMethod.Transcode;
	if (mediaSource.SupportsDirectPlay) playMethod = PlayMethod.DirectPlay;
	else if (mediaSource.SupportsDirectStream) playMethod = PlayMethod.DirectStream;
	const url = mediaSource.SiloStreamUrl;
	const isHls = mediaSource.TranscodingSubProtocol === 'hls';
	const audioStreams = extractAudioStreams(mediaSource);
	const subtitleStreams = extractSubtitleStreams(mediaSource, itemId, creds, storedSettings.assDirectPlay === false, url, playMethod,
		storedSettings.enablePgsRendering === false);
	// On another file than the one asked for (another version), an index from the old one names another track, so the
	// plan's own tracks are the ones playing.
	const movedFile = options.mediaSourceId != null && String(mediaSource.Id) !== String(options.mediaSourceId);
	// A track the player switched to itself while Silo answered is still the one on, when the original file goes on.
	const switched = askedFrom && currentSession === askedFrom && askedFrom.audioStreamIndex !== audioBefore &&
		askedFrom.playSessionId === playbackInfo.PlaySessionId && String(askedFrom.mediaSourceId) === String(mediaSource.Id) &&
		askedFrom.playMethod === PlayMethod.DirectPlay && playMethod === PlayMethod.DirectPlay;
	const askedAudio = switched ? askedFrom.audioStreamIndex : options.audioStreamIndex;
	const selectedAudio = movedFile ? mediaSource.DefaultAudioStreamIndex : askedAudio ?? mediaSource.DefaultAudioStreamIndex;

	const replaced = currentSession;
	const stale = typeof options.isCurrent === 'function' && !options.isCurrent();
	if (!stale) {
		replaceSession({
			itemId,
			playSessionId: playbackInfo.PlaySessionId,
			mediaSourceId: mediaSource.Id,
			liveStreamId: null,
			mediaSource,
			playMethod,
			reportedPlayMethod: playMethod,
			startPositionTicks: options.startPositionTicks || 0,
			capabilities,
			audioStreamIndex: selectedAudio,
			subtitleStreamIndex: movedFile ? mediaSource.DefaultSubtitleStreamIndex ?? -1 : requestedSubtitleStreamIndex,
			maxBitrate: options.maxBitrate,
			// A seek Silo replans and an audio or subtitle switch ask again with the session, so they keep the version.
			pinVersion: options.pinVersion === true,
			allowDirectPlay,
			allowDirectStream,
			refusedAudio,
			av1Refused,
			videoCopyRefused,
			serverCredentials: creds
		});
	}
	if (stale && mediaSource.LiveStreamId) api.closeLiveStream(mediaSource.LiveStreamId).catch(() => {});
	// Silo retired the playing session (it expired, or the server was reset) and this plan started a new one. A seek on
	// webOS reports no start for it, so the new session's control lane opens here (a second start only refreshes it).
	if (!stale && replaced?.itemId === itemId && replaced.playSessionId !== playbackInfo.PlaySessionId) {
		api.reportPlaybackStart({ItemId: itemId, PlaySessionId: playbackInfo.PlaySessionId}).catch(() => {});
	}

	let mimeType;
	if (isHls) mimeType = 'application/x-mpegURL';
	else mimeType = getMimeType(mediaSource.Container) || mediaSource.SiloStreamMimeType;

	return {
		url,
		playSessionId: playbackInfo.PlaySessionId,
		mediaSourceId: mediaSource.Id,
		mediaSource,
		playMethod,
		mimeType,
		isAudio: false,
		runTimeTicks: mediaSource.RunTimeTicks,
		audioStreams,
		subtitleStreams,
		chapters: extractChapters(mediaSource),
		defaultAudioStreamIndex: mediaSource.DefaultAudioStreamIndex,
		selectedAudioStreamIndex: selectedAudio,
		defaultSubtitleStreamIndex: mediaSource.DefaultSubtitleStreamIndex,
		startPositionTicks
	};
};

const subtitleFileUrl = (subtitleStream, format) => {
	if (!currentSession) return null;
	if (subtitleStream.isImageBased || servesSidecars(currentSession.serverCredentials)) return subtitleStream.deliveryUrl || null;

	const {itemId, mediaSourceId, serverCredentials} = currentSession;
	const serverUrl = serverCredentials?.serverUrl || jellyfinApi.getServerUrl();
	const apiKey = serverCredentials?.accessToken || jellyfinApi.getApiKey();

	return `${serverUrl}/Videos/${itemId}/${mediaSourceId}/Subtitles/${subtitleStream.index}/Stream.${format}?${jellyfinApi.getTokenParam(serverCredentials?.serverType)}=${apiKey}`;
};

// The raw ASS or SSA file, which keeps its styling.
export const getAssSubtitleUrl = (subtitleStream) => (subtitleStream?.isAss ? subtitleFileUrl(subtitleStream, 'ass') : null);

// Tracks listed again while the file plays, after a download, with what a platform's own player draws of them.
export const withHostSubtitles = (subtitleStreams, playMethod) => {
	let embeddedOrdinal = 0;
	return subtitleStreams.map((stream) => {
		const inBandOrdinal = stream.isExternal ? -1 : embeddedOrdinal++;
		const directPlay = playMethod === PlayMethod.DirectPlay;
		const inFile = !stream.isExternal && directPlay;
		if (!rendersSubtitleInHost(stream.codec, inFile, directPlay ? currentSession?.mediaSource : null)) return stream;
		return {...stream, hostRendered: true, hostOrdinal: inFile ? inBandOrdinal : -1, isBurnIn: stream.isBurnIn && !isBurnInSubtitleCodec(stream.codec)};
	});
};

// Where a platform's own player reads a track it draws: its stream index, its place among the subtitles of the file
// being played, and the address of its own file when it isn't in that one. Null for a track it doesn't draw.
export const getHostSubtitle = (subtitleStream) => {
	if (!subtitleStream?.hostRendered || subtitleStream.isBurnIn) return null;
	const {index, hostOrdinal: ordinal} = subtitleStream;
	if (ordinal >= 0) return {index, ordinal, url: null};
	const url = subtitleFileUrl(subtitleStream, subtitleStream.isAss ? 'ass' : 'srt');
	return url ? {index, ordinal, url} : null;
};

const supportedAssFontMimeTypes = [
	'application/vnd.ms-opentype',
	'application/font-sfnt',
	'application/x-font-ttf',
	'application/x-truetype-font',
	'font/collection',
	'font/sfnt',
	'font/otf',
	'font/ttf',
	'font/woff',
	'font/woff2'
];

export const getAssFontsUrl = (subtitleStream) => {
	if (!subtitleStream?.isAss || !currentSession) return [];

	const {mediaSource, serverCredentials} = currentSession;
	const serverUrl = serverCredentials?.serverUrl || jellyfinApi.getServerUrl();
	const apiKey = serverCredentials?.accessToken || jellyfinApi.getApiKey();
	const tokenParam = jellyfinApi.getTokenParam(serverCredentials?.serverType);
	const embeddedFonts = (mediaSource?.MediaAttachments || [])
		.filter((attachment) => supportedAssFontMimeTypes.includes(attachment.MimeType))
		.map((attachment) => attachment.DeliveryUrl ? `${serverUrl}${attachment.DeliveryUrl}?${tokenParam}=${apiKey}` : '')
		.filter(Boolean);

	return embeddedFonts;
};

// Native <track> elements don't work reliably on webOS, so subtitles are drawn by the app from the
// server's .js format, which is JSON with a TrackEvents array.
export const fetchSubtitleData = async (subtitleStream) => {
	if (!subtitleStream || !currentSession) return null;

	const {itemId, mediaSourceId, serverCredentials} = currentSession;
	const serverUrl = serverCredentials?.serverUrl || jellyfinApi.getServerUrl();
	const apiKey = serverCredentials?.accessToken || jellyfinApi.getApiKey();

	if (!subtitleStream.isTextBased) return null;

	// Plex and Silo hand out a sidecar file as it is, so it's parsed here.
	if (servesSidecars(serverCredentials)) {
		if (!subtitleStream.deliveryUrl) return null;
		try {
			const response = await corsFreeFetch(subtitleStream.deliveryUrl);
			if (!response.ok) throw new Error(`Failed to fetch subtitles: ${response.status}`);
			return {TrackEvents: parseSubtitleText(await response.text())};
		} catch (err) {
			console.error('[Playback] Failed to fetch subtitle data:', err);
			return null;
		}
	}

	const base = `${serverUrl}/Videos/${itemId}/${mediaSourceId}/Subtitles/${subtitleStream.index}`;
	const auth = `${jellyfinApi.getTokenParam(serverCredentials?.serverType)}=${apiKey}`;

	const cuesOf = (text) => {
		const events = parseSubtitleText(text);
		return events.length ? {TrackEvents: events} : null;
	};

	try {
		const response = await fetch(`${base}/Stream.js?${auth}`);
		let parsed = null;
		if (response.ok) {
			const text = await response.text();
			try {
				parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
			} catch {
				// Some Emby-compatible servers (ZSpace) send the file as it is, whatever format is asked for.
				const cues = cuesOf(text);
				if (cues) return cues;
			}
			if (parsed?.TrackEvents?.length) return parsed;
		} else if (response.status === 500) {
			// The server tried and failed to extract the track, and asking again in another format would only repeat that.
			throw new Error(`Failed to fetch subtitles: ${response.status}`);
		}
		// A server that can't convert to .js at all may still serve the file itself.
		const file = await fetch(`${base}/Stream.srt?${auth}`);
		const cues = file.ok ? cuesOf(await file.text()) : null;
		// A .js with an empty cue list is kept when the file has none either.
		if (!cues && Array.isArray(parsed?.TrackEvents)) return parsed;
		if (!cues) {
			const first = !response.ok ? `.js ${response.status}` : parsed ? `.js without TrackEvents (${JSON.stringify(parsed).slice(0, 120)})` : 'an unreadable .js';
			throw new Error(`Failed to fetch subtitles: ${first}, then .srt ${file.ok ? 'without cues' : file.status}`);
		}
		return cues;
	} catch (err) {
		console.error('[Playback] Failed to fetch subtitle data:', err);
		return null;
	}
};

// Chapters live on the item, not on the media source.
export const fetchItemChapters = async (itemId, item) => {
	if (item?.Chapters?.length > 0) {
		return mapChapters(item.Chapters);
	}
	try {
		const api = item ? getApiForItem(item) : jellyfinApi.api;
		const fullItem = await api.getItem(itemId);
		if (fullItem?.Chapters?.length > 0) {
			return mapChapters(fullItem.Chapters);
		}
	} catch (e) {
		console.warn('[playback] Failed to fetch item chapters:', e.message);
	}
	return [];
};

export const getTrickplayInfo = async (itemId) => {
	if (jellyfinApi.getServerType() === 'emby') return null;
	try {
		const serverUrl = jellyfinApi.getServerUrl();
		const apiKey = jellyfinApi.getApiKey();
		const response = await fetch(`${serverUrl}/Videos/${itemId}/Trickplay?ApiKey=${apiKey}`);
		if (response.ok) {
			return response.json();
		}
	} catch (e) { void e; }
	return null;
};

export const getMediaSegments = async (itemId) => {
	const segments = {
		introStart: null,
		introEnd: null,
		creditsStart: null,
		creditsEnd: null,
		// Every segment the server knows about, so the skip prompt can offer recaps
		// and previews as well as the two the rest of the player reads directly.
		list: []
	};

	// Emby has no /MediaSegments endpoint, so it goes straight to the chapter markers.
	try {
		const data = jellyfinApi.getServerType() === 'emby' ? null : await jellyfinApi.api.getMediaSegments(itemId);
		if (data?.Items && data.Items.length > 0) {
			for (const seg of data.Items) {
				const type = seg.Type?.toLowerCase();
				if (seg.StartTicks == null) continue;
				segments.list.push({type: type === 'credits' ? 'outro' : type, start: seg.StartTicks, end: seg.EndTicks ?? null});
				if (type === 'intro') {
					segments.introStart = seg.StartTicks;
					segments.introEnd = seg.EndTicks;
				} else if (type === 'outro' || type === 'credits') {
					segments.creditsStart = seg.StartTicks;
					segments.creditsEnd = seg.EndTicks ?? null;
				}
			}
			if (segments.introStart !== null || segments.creditsStart !== null) return segments;
		}
	} catch (e) {
		console.warn('[Playback] Media Segments API not available, falling back to chapters:', e.message);
	}

	try {
		const item = await jellyfinApi.api.getItemWithChapters(itemId);

		if (item?.Chapters) {
			const introIndex = item.Chapters.findIndex(c =>
				c.MarkerType === 'IntroStart' ||
				c.Name?.toLowerCase().includes('intro')
			);
			if (introIndex >= 0) {
				segments.introStart = item.Chapters[introIndex].StartPositionTicks;
				if (introIndex + 1 < item.Chapters.length) {
					segments.introEnd = item.Chapters[introIndex + 1].StartPositionTicks;
				} else {
					segments.introEnd = segments.introStart + 1200000000; // 2 minutes
				}
			}

			const creditsIndex = item.Chapters.findIndex(c =>
				c.MarkerType === 'Credits' ||
				c.Name?.toLowerCase().includes('credit')
			);
			if (creditsIndex >= 0) {
				segments.creditsStart = item.Chapters[creditsIndex].StartPositionTicks;
				// A chapter marker carries no end, and the skip prompt only offers a
				// segment it can seek past, so the credits run to the next chapter or
				// to the end of the item.
				segments.creditsEnd = creditsIndex + 1 < item.Chapters.length
					? item.Chapters[creditsIndex + 1].StartPositionTicks
					: (item.RunTimeTicks ?? null);
			}

			if (segments.introStart !== null) {
				segments.list.push({type: 'intro', start: segments.introStart, end: segments.introEnd});
			}
			if (segments.creditsStart !== null) {
				segments.list.push({type: 'outro', start: segments.creditsStart, end: segments.creditsEnd});
			}
		}
	} catch (e) {
		console.warn('[Playback] Failed to fetch chapters for segments:', e.message);
	}

	return segments;
};

// A step of -1 finds the episode before this one instead.
export const getNextEpisode = async (item, step = 1) => {
	if (item.Type !== 'Episode' || !item.SeriesId) return null;
	try {
		// This is the episode right after the current one in air order. /Shows/NextUp would give the series'
		// first unwatched episode, so finishing a later one would jump back to earlier gaps.
		const seasonId = item.SeasonId || item.ParentId;
		if (!seasonId) return null;

		const api = getApiForItem(item);
		const episodesResult = await api.getEpisodes(item.SeriesId, seasonId);
		const next = findNextInSeason(episodesResult.Items, item.Id, step);
		if (next) return next;

		// End of season, so roll into the first episode of the next one, or the last of the one before.
		const seasonsResult = await api.getSeasons(item.SeriesId);
		const nextSeason = findNextSeason(seasonsResult.Items, seasonId, item.ParentIndexNumber, step);
		if (!nextSeason) return null;

		const nextSeasonEpisodes = await api.getEpisodes(item.SeriesId, nextSeason.Id);
		return firstPlayableEpisode(nextSeasonEpisodes.Items, step);
	} catch (e) {
		console.warn('[playback] Failed to get next episode:', e.message);
		return null;
	}
};

// notNative: the TV can't play the track from the original file itself. refusedCodec: it can't decode the track at all.
export const changeAudioStream = async (streamIndex, currentPositionTicks, notNative = false, refusedCodec = null) => {
	if (!currentSession) return null;

	// Direct play serves the file as it is, which always plays the default audio track whatever
	// AudioStreamIndex says. A server remux has the same quality and honors the track choice.
	const newInfo = await getPlaybackInfo(currentSession.itemId, {
		...currentSession,
		item: currentSessionItem(),
		audioStreamIndex: streamIndex,
		startPositionTicks: currentPositionTicks ?? currentSession.startPositionTicks,
		enableDirectPlay: false,
		audioNotNative: notNative === true,
		...(refusedCodec && {refusedAudio: {index: streamIndex, codec: refusedCodec}, directPlayFailed: true})
	});

	return newInfo;
};

// Whether the playing Silo stream still carries a token the session has since replaced. Silo checks the stream's
// token= on every segment and range request, so the stream stops once that token expires. The session
// refreshes at four fifths of a token's life, which leaves the old one time to be swapped out.
const streamTokenReplaced = (url, serverUrl, currentToken) => {
	const token = url && /[?&]token=([^&#]*)/.exec(url);
	const server = String(serverUrl || '').replace(/\/+$/, '');
	// A stream from another server is on that server's token.
	if (!token || !server || !currentToken || !url.startsWith(`${server}/`)) return false;
	return decodeURIComponent(token[1]) !== currentToken;
};

export const siloStreamTokenRenewed = () => streamTokenReplaced(currentSession?.mediaSource?.SiloStreamUrl,
	jellyfinApi.getServerUrl(), jellyfinApi.getApiKey());

// A seek the stream can't make itself (a Silo remux that only plays forward): the same title is asked for again at
// the position, which Silo serves by replanning the session there.
export const reanchorAt = (positionTicks) => (currentSession
	? getPlaybackInfo(currentSession.itemId, {...currentSession, item: currentSessionItem(), startPositionTicks: positionTicks})
	: null);

// `positionTicks` is where the new stream starts, for Silo, which replans the session there.
export const changeSubtitleStream = async (streamIndex, positionTicks) => {
	if (!currentSession) return null;

	// A transcode stays a transcode, so a subtitle switch doesn't try direct play again.
	const forceTranscode = currentSession.playMethod === PlayMethod.Transcode;

	const newInfo = await getPlaybackInfo(currentSession.itemId, {
		...currentSession,
		item: currentSessionItem(),
		subtitleStreamIndex: streamIndex,
		...(positionTicks != null && {startPositionTicks: positionTicks}),
		...(forceTranscode && {
			enableDirectPlay: false,
			enableDirectStream: false,
			enableTranscoding: true
		})
	});

	return newInfo;
};

// Where the TV's volume sits, so a client controlling this one shows the level it's really at. It's
// read again each time, so a change made on the set's own remote reaches the next report.
const volumeReport = () => {
	const state = lastVolumeState();
	getVolumeState();
	return state ? {VolumeLevel: Math.round(state.volume), IsMuted: state.muted} : {IsMuted: false};
};

// The request that ends the current session on its server, ready to send
// without any help from the API client. It names the live stream too, since no
// other request follows it and the server only lets a tuner go when the stop
// says which stream it held.
const stopRequest = (positionTicks) => {
	if (!currentSession) return null;

	const creds = currentSession.serverCredentials;
	let serverUrl = creds?.serverUrl || jellyfinApi.getServerUrl();
	const token = creds?.accessToken || jellyfinApi.getApiKey();
	if (!serverUrl || !token) return null;

	serverUrl = serverUrl.trim().replace(/\/+$/, '');
	if (!/^https?:\/\//i.test(serverUrl)) serverUrl = 'http://' + serverUrl;

	// Silo's stop is a DELETE with the account's headers, which a beacon can't send. Silo ends a session that stops
	// reporting on its own.
	if (isSiloCreds(creds)) return null;

	// Plex takes its stop as a timeline report, all of it in the address.
	if (isPlexCreds(creds)) {
		const endpoint = apiForSession(currentSession).stoppedTimelineUrl({
			ItemId: currentSession.itemId,
			PlaySessionId: currentSession.playSessionId,
			PositionTicks: positionTicks || 0
		});
		return endpoint ? {endpoint, json: ''} : null;
	}

	const liveStreamId = currentSession.liveStreamClosed ? null : currentSession.liveStreamId;
	return {
		endpoint: `${serverUrl}/Sessions/Playing/Stopped?${jellyfinApi.getTokenParam(creds?.serverType)}=${encodeURIComponent(token)}`,
		json: JSON.stringify({
			ItemId: currentSession.itemId,
			PlaySessionId: currentSession.playSessionId,
			MediaSourceId: currentSession.mediaSourceId,
			...(liveStreamId && {LiveStreamId: liveStreamId}),
			PositionTicks: positionTicks || 0,
			PlayMethod: currentSession.reportedPlayMethod || currentSession.playMethod,
			AudioStreamIndex: currentSession.audioStreamIndex,
			SubtitleStreamIndex: currentSession.subtitleStreamIndex
		})
	};
};

// Page scripts freeze once the app is in the background on Fire TV and on Xbox,
// so the shell that hosts the page gets what it needs to end the session itself.
let shellBridge = null;
loadShellBridge().then((mod) => {
	shellBridge = mod;
});

const forShell = ({endpoint, json}) => ({
	stopUrl: endpoint,
	headers: {'Content-Type': 'application/json'},
	body: json
});

const shareStopWithShell = (positionTicks) => {
	if (!shellBridge) return;
	const request = stopRequest(positionTicks);
	shellBridge.postToShell('PLAYBACK_SESSION', request && forShell(request));
};

export const reportStart = async (positionTicks = 0) => {
	if (!currentSession) return;
	// Once playback starts again, a stop at the same position is a new one.
	delete currentSession.lastStopBeaconKey;
	delete currentSession.stoppedByShell;
	if (currentSession.liveStreamId && reportsLiveStream(currentSession.serverCredentials)) currentSession.liveStreamReported = true;

	try {
		await apiForSession(currentSession).reportPlaybackStart({
			ItemId: currentSession.itemId,
			PlaySessionId: currentSession.playSessionId,
			MediaSourceId: currentSession.mediaSourceId,
			...reportedLiveStream(currentSession),
			PositionTicks: positionTicks,
			CanSeek: true,
			IsPaused: false,
			...volumeReport(),
			PlayMethod: currentSession.reportedPlayMethod || currentSession.playMethod,
			RepeatMode: 'RepeatNone'
		});
	} catch (e) {
		console.warn('[playback] Failed to report start:', e.message);
	}
};

export const reportProgress = async (positionTicks, options = {}) => {
	if (!currentSession) return;
	const reporting = currentSession.playSessionId;
	const generation = endedHoldGeneration;

	try {
		const api = apiForSession(currentSession);
		const info = {
			ItemId: currentSession.itemId,
			PlaySessionId: currentSession.playSessionId,
			MediaSourceId: currentSession.mediaSourceId,
			...reportedLiveStream(currentSession),
			PositionTicks: positionTicks,
			CanSeek: true,
			IsPaused: options.isPaused || false,
			...volumeReport(),
			PlayMethod: currentSession.reportedPlayMethod || currentSession.playMethod,
			AudioStreamIndex: currentSession.audioStreamIndex,
			SubtitleStreamIndex: currentSession.subtitleStreamIndex
		};
		currentSession.positionTicks = positionTicks;

		if (options.eventName) {
			info.EventName = options.eventName;
		}

		shareStopWithShell(positionTicks);
		await api.reportPlaybackProgress(info);
	} catch (e) {
		// Only the session still playing closes the player: a report the viewer retired (a stop, another item)
		// closes nothing. A replan keeps Silo's session id, so a report sent before one still counts. Backgrounding
		// sends Silo no stop, so its session still plays.
		if (!isEndedOnServer(e) || currentSession?.playSessionId !== reporting) return;
		if (!holdEndedOnServer(e.itemId, generation)) return;
		stopProgressReporting(); // eslint-disable-line no-use-before-define
		tellEndedOnServer(e.itemId);
	}
};

const sessionServerKey = (session) => siloServerKey(session.serverCredentials?.serverUrl || jellyfinApi.getServerUrl());

// Whether the player plays this Silo session on this server. A replan keeps the session id, so it holds through one.
export const playsSiloSession = (baseUrl, playSessionId) => Boolean(currentSession && playSessionId &&
	currentSession.playSessionId === playSessionId && sessionServerKey(currentSession) === siloServerKey(baseUrl));

// An admin terminated the playing session from Silo's dashboard: Silo has already ended it, so the player stops at
// once, as it does on a progress report refused with 410, and says why. Any other session is left alone.
export const endSessionByServer = (playSessionId, reason = null, retire = null) => {
	if (!currentSession || currentSession.playSessionId !== playSessionId) return false;
	const itemId = currentSession.itemId;
	if (!holdEndedOnServer(itemId, endedHoldGeneration)) return false;
	// The session is already over on Silo, so the player's stop doesn't ask Silo again and wait on the answer.
	retire?.();
	stopProgressReporting(); // eslint-disable-line no-use-before-define
	tellEndedOnServer(itemId, reason);
	return true;
};

const sendStopRequest = ({endpoint, json}) => {
	// Fire TV's page is a file:// one, and servers don't take a beacon with JSON from those.
	if (isVega() && shellBridge) {
		shellBridge.postToShell('PLAYBACK_STOP', forShell({endpoint, json}));
		currentSession.stoppedByShell = true;
		return true;
	}

	if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
		try {
			return navigator.sendBeacon(endpoint, new Blob([json], {type: 'application/json'}));
		} catch (e) {
			void e;
		}
	}

	// webOS 3 has no sendBeacon, and an async request dies with the suspended
	// process, so a blocking one is the only transport that gets through.
	try {
		const xhr = new window.XMLHttpRequest();
		xhr.open('POST', endpoint, false);
		xhr.setRequestHeader('Content-Type', 'application/json');
		xhr.send(json);
		return xhr.status >= 200 && xhr.status < 300;
	} catch (e) {
		void e;
		return false;
	}
};

// Every stop the server gets fires its PlaybackStopped listeners, so a scrobbler
// like Trakt rejects a repeat of a stop it already has.
const stopKey = (session, positionTicks) => `${session.playSessionId}:${positionTicks || 0}`;

export const reportStopBeacon = (positionTicks) => {
	const request = stopRequest(positionTicks);
	if (!request) return false;
	const key = stopKey(currentSession, positionTicks);
	// The server already has this exact stop, so it counts as sent.
	if (key === currentSession.lastStopBeaconKey) return true;
	const sent = sendStopRequest(request);
	if (sent) {
		currentSession.lastStopBeaconKey = key;
		// The stop that went out named the live stream, so the server has let it go.
		// A later stop must not close it again, since the server counts viewers and a
		// second close on a stream shared with another set takes theirs as well.
		currentSession.liveStreamClosed = true;
	}
	return sent;
};

export const stopProgressReporting = () => {
	if (progressInterval) {
		clearInterval(progressInterval);
		progressInterval = null;
	}
};

// The platform freezes script execution the moment the app is backgrounded, and
// a kill while suspended runs no handlers at all, so nothing deferred can be
// trusted to happen. The stop goes out inside the background handler itself, the
// session is kept locally, and consumeBackgroundStopFired tells the resume path
// to re-report start on it.
let backgroundStopFired = false;

export const reportBackgroundStop = (positionTicks) => {
	if (!currentSession) return;
	shareStopWithShell(positionTicks);
	reportStopBeacon(positionTicks);
	// The reporting loop stops, so it can't revive the session the server was just told to end.
	stopProgressReporting();
	backgroundStopFired = true;
};

// Returns true at most once per background stop, so the resume path knows it must
// re-report start instead of assuming the session is still live on the server.
export const consumeBackgroundStopFired = () => {
	const fired = backgroundStopFired;
	backgroundStopFired = false;
	return fired;
};

// Lets go of the session without telling the server, for when its stop already
// went out, so nothing reports on it again.
export const discardCurrentSession = () => {
	currentSession = null;
	shareStopWithShell(null);
	stopProgressReporting();
};

export const reportStop = async (positionTicks) => {
	// A normal stop replaces an earlier background stop.
	backgroundStopFired = false;

	// Let go of the session before the request goes out, so a next item that opens its own while
	// this stop is in flight keeps it, and nothing reports on this one in the meantime.
	const session = currentSession;
	if (!session) return;
	discardCurrentSession();

	// A beacon already sent this exact stop. The one Fire TV's shell sent counts at any position, since the
	// player closes right behind it and its clock may have moved on a little.
	if (!session.stoppedByShell && stopKey(session, positionTicks) !== session.lastStopBeaconKey) {
		const generation = endedHoldGeneration;
		const liveStream = reportedLiveStream(session);
		if (liveStream) session.liveStreamClosed = true;
		let stopping = null;
		try {
			stopping = apiForSession(session).reportPlaybackStopped({
				ItemId: session.itemId,
				PlaySessionId: session.playSessionId,
				MediaSourceId: session.mediaSourceId,
				...liveStream,
				PositionTicks: positionTicks
			});
			stopsOnTheirWay.set(session.itemId, stopping);
			// Silo found an admin had already ended it: a fallback or reload starting the item again is turned away.
			// A start that gave up waiting for this stop already plays the item again, so its player is told.
			if ((await stopping)?.endedOnServer && holdEndedOnServer(session.itemId, generation) &&
				currentSession?.itemId === session.itemId) tellEndedOnServer(session.itemId);
		} catch (e) {
			console.warn('[playback] Failed to report stop:', e.message);
		} finally {
			if (stopping && stopsOnTheirWay.get(session.itemId) === stopping) stopsOnTheirWay.delete(session.itemId);
		}
	}

	await closeLiveStreamOnce(session);
};

// Moving on from Next Up in the credits counts the item as watched, even where the credits start under the
// server's own threshold: the stop goes in at its end, then it's marked played.
export const reportFinished = async (item, runTimeTicks, fallbackTicks) => {
	await reportStop(runTimeTicks > 0 ? runTimeTicks : fallbackTicks);
	getApiForItem(item).setWatched(item.Id, true).catch(() => {});
};

export const startProgressReporting = (getPositionTicks, intervalMs = 10000, getPlayState) => {
	stopProgressReporting();

	progressInterval = setInterval(async () => {
		const ticks = getPositionTicks();
		if (ticks != null) {
			const options = getPlayState ? getPlayState() : {};
			await reportProgress(ticks, options);
		}
	}, intervalMs);
};

export const getCurrentSession = () => currentSession;

// Whether the set can decode this audio stream as delivered. Negotiation checks this on open,
// but a track switch mid playback skips it, and handing AVPlay something it can't decode
// freezes the picture with no error.
export const canPlayAudioStreamNatively = async (stream, options = {}) => {
	if (!stream) return false;
	const capabilities = currentSession?.capabilities || await getDeviceCapabilities(options);
	const passthroughSettings = await getPlaybackAudioSettings(options);
	return isVideoAudioPlayable(stream, capabilities, passthroughSettings);
};

// For a native track switch, which needs no reload.
export const updateCurrentSession = (updates) => {
	if (!currentSession) return;
	if (updates.audioStreamIndex !== undefined) {
		currentSession.audioStreamIndex = updates.audioStreamIndex;
		// Silo plans from the track the player plays, which can be one it switched to itself.
		if (isSiloCreds(currentSession.serverCredentials)) {
			try {
				getApiForItem(currentSessionItem()).noteAudioPlaying?.(currentSession.playSessionId, updates.audioStreamIndex);
			} catch (e) {
				console.warn('[playback] Silo couldn\'t note the playing audio:', e.message);
			}
		}
	}
	if (updates.subtitleStreamIndex !== undefined) {
		currentSession.subtitleStreamIndex = updates.subtitleStreamIndex;
	}
};

export const isDirectPlay = () => currentSession?.playMethod === PlayMethod.DirectPlay;

// What the server says it's doing with a running transcode, or nothing when it doesn't answer in time.
export const getTranscodingInfo = async () => {
	if (currentSession?.playMethod !== PlayMethod.Transcode) return null;
	try {
		const sessions = await apiForSession(currentSession).getOwnSessions();
		return (Array.isArray(sessions) && sessions[0]?.TranscodingInfo) || null;
	} catch {
		return null;
	}
};
