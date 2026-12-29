// Playback on Silo. Silo decides how a title plays: the app says what this TV can decode, read from the same device
// profile Jellyfin gets, and Silo answers with a plan that comes back here in the PlaybackInfo shape the player reads.
// While a plan plays, a new request for the same title is a replan of the same session.

import {SILO_TRACKS_KEY, isSiloStoredStream, siloAddedSubtitleStream, siloNextStreamIndex, siloStreamIndexForTrack, siloTrackForStreamIndex} from './siloMediaSources';
import {TICKS_PER_SECOND} from './siloMapper';
import {resolveSiloUrl} from '../utils/siloUrls';
import {isClientUpgradeRequired} from './siloSession';

const START_RETRY_BUDGET_MS = 60000;
const REPLAN_RETRY_BUDGET_MS = 30000;
const STOP_RETRY_BUDGET_MS = 30000;
const START_TIMEOUT_MS = 45000;

// Smart TVs load streams and sidecars without the app's headers, so every address carries what it needs.
const TRAITS = {
	managesDynamicRange: false,
	selectsAnyAudioTrack: false,
	playsProgressive: true,
	playsHls: true,
	playsHlsNatively: false,
	rendersEmbeddedSubtitles: false,
	drawsAssStyling: true,
	loadsFontAttachments: false,
	sendsRequestHeaders: false,
	wantsMpegtsHlsCopies: false,
	playsHevcFmp4Hls: true,
	playsDolbyVision8BaseLayer: false,
	needsDvh1ForMkvDolbyVision: false,
	knowsItsDisplay: false,
	displayShowsHdr10Plus: true,
	showsDolbyVisionOnlyInOriginal: false,
	dolbyVision8BaseLayerIds: null,
	playsDolbyVision7Original: false
};

// webOS's player can't play Silo's progressive remux: a piped fragmented MP4 has no overall duration or index, so the
// TV takes the first fragment for the whole stream and stalls. HLS carries the duration in its playlist, and the TV's
// own player plays it, which is what lets Silo keep a copied Dolby Vision track marked as Dolby Vision.
// Tizen's AVPlay fails on HEVC copied into fMP4 HLS on several firmwares (2018 and 2019 sets above all), and its Jellyfin
// profile sends H.264 and HEVC as TS for that reason, so Silo's HLS copies are asked for in MPEG-TS there too.
// webOS (the element's audioTracks) and Tizen (AVPlay) put any audio track of the original file on themselves, so a
// non-default track still direct plays. Without the claim Silo remuxes for it, and on webOS an AV1 file that can't go
// in HLS is then transcoded. The Fire TV and Xbox WebViews have no audioTracks, only the players of their hosts, which
// their capabilities report.
// Both TVs play a Dolby Vision profile 8 file without Dolby Vision as its HDR10 or HLG base layer, which their
// profiles list as DOVIWithHDR10. Without the claim Silo removes the Dolby Vision in a remux, which also turns DTS-HD
// audio into its DTS core. webOS before 25 plays no Dolby Vision file in MKV, base layer or not, and its profile lists
// dvh1 for MKV only from 25 on, so there an MKV file keeps the remux.
// A TV app runs on the panel itself, so what the TV decodes is what it shows. A stick drives a display it can't see,
// so its HDR stays unknown and Silo maps HDR down for it.
const PLATFORM_TRAITS = {
	webos: {playsProgressive: false, playsHlsNatively: true, selectsAnyAudioTrack: true, playsDolbyVision8BaseLayer: true, needsDvh1ForMkvDolbyVision: true, knowsItsDisplay: true},
	tizen: {wantsMpegtsHlsCopies: true, selectsAnyAudioTrack: true, playsDolbyVision8BaseLayer: true, knowsItsDisplay: true}
};

// The Xbox's host asks the display for its HDMI modes, and the console player switches it to HDR10 or Dolby Vision
// for the stream, so with that player on the profile's HDR is what the display shows. It also plays a Dolby Vision
// profile 8 file as its HDR10 base layer when there's no Dolby Vision. The WebView's element shows no HDR at all.
// Only a file the host opens itself is tagged for the console's Dolby Vision processor, so a remux has to come without
// it. The player stalls on the first segment of an HLS copy that carries Dolby Vision, which is what Silo makes of a
// profile 7 file for a client that shows profile 8.
// The base layer it plays is the HDR10 one (compatibility id 1): the HLG and SDR bases of profiles 8.4 and 8.2 aren't
// offered on their own there.
// Without a server that reads that list the claim would stand for every base layer, so it isn't made there.
// The host can fail to read the display, which is then unknown and not one without HDR. The console player takes an
// HDR10+ file and shows it as HDR10, so the display it reports has no HDR10+.
// Silo sends a profile 7 file as it is only to a client that says it deals with the two layers itself. The console
// player does: the console's processor shows the file in Dolby Vision, and without it the HDR10 base layer plays.
const XBOX_CONSOLE_PLAYER_TRAITS = {knowsItsDisplay: true, playsDolbyVision8BaseLayer: true, dolbyVision8BaseLayerIds: [1], showsDolbyVisionOnlyInOriginal: true, playsDolbyVision7Original: true};

// Tizen before 6 can't play HEVC in fMP4 HLS, which is the only way Silo packages an HEVC encode.
export const siloTraitsFor = (platform, capabilities) => ({
	...TRAITS,
	...PLATFORM_TRAITS[platform],
	...(platform === 'tizen' && capabilities?.tizenVersion < 6 ? {playsHevcFmp4Hls: false} : null),
	...(platform === 'xbox' && capabilities?.nativePlayer === true
		? {...XBOX_CONSOLE_PLAYER_TRAITS, knowsItsDisplay: capabilities.displayKnown === true, displayShowsHdr10Plus: capabilities.hdr10Plus === true}
		: null),
	...(typeof capabilities?.selectsAnyAudioTrack === 'boolean' ? {selectsAnyAudioTrack: capabilities.selectsAnyAudioTrack} : null)
});

// Only Tizen's, the Xbox's and Fire TV's traits depend on the TV, and all keep their capabilities after the first read.
const READS_CAPABILITIES = ['tizen', 'xbox', 'vega'];

export const siloNewUuid = () => {
	const bytes = [];
	for (let i = 0; i < 16; i++) bytes.push(Math.floor(Math.random() * 256));
	bytes[6] = (bytes[6] & 0x0f) | 0x40;
	bytes[8] = (bytes[8] & 0x3f) | 0x80;
	const hex = bytes.map((b) => ('0' + b.toString(16)).slice(-2));
	return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10).join('')}`;
};

const profiles = (list) => (Array.isArray(list) ? list.filter((p) => p && typeof p === 'object') : []);
const csv = (value) => (typeof value === 'string' ? value.split(',').map((v) => v.trim().toLowerCase()).filter(Boolean) : []);
const union = (lists) => {
	const out = [];
	lists.forEach((list) => list.forEach((v) => {
		if (!out.includes(v)) out.push(v);
	}));
	return out;
};
const withAliases = (containers) => {
	const out = containers.slice();
	if (out.includes('mkv') && !out.includes('matroska')) out.push('matroska');
	if (out.includes('matroska') && !out.includes('mkv')) out.push('mkv');
	return out;
};

// A codec whose profile condition says VideoProfile equals none is one the TV never plays.
const excludedVideoCodecs = (codecProfiles) => {
	const out = [];
	codecProfiles.forEach((p) => {
		if (p.Type !== 'Video' || profiles(p.ApplyConditions).length) return;
		const never = profiles(p.Conditions).some((c) => c.Condition === 'Equals' && c.Property === 'VideoProfile' && String(c.Value).toLowerCase() === 'none');
		if (never) out.push(...csv(p.Codec));
	});
	return out;
};

// The profiles a codec's rule lists as the only ones the TV decodes, as Silo's video_decode entries. Silo reads a
// declared entry as narrowing the codec claim, so a TV that lists H.264 High but not High 10 isn't sent a 10-bit copy.
const videoDecodeEntries = (codecProfiles, videoCodecs) => {
	const out = [];
	codecProfiles.forEach((p) => {
		if (p.Type !== 'Video' || profiles(p.ApplyConditions).length) return;
		const rule = profiles(p.Conditions).find((c) => c.Condition === 'EqualsAny' && c.Property === 'VideoProfile');
		const names = rule ? String(rule.Value).split('|').map((v) => v.trim()).filter(Boolean) : [];
		if (!names.length) return;
		csv(p.Codec).forEach((codec) => {
			if (videoCodecs.includes(codec) && !out.some((d) => d.codec === codec)) out.push({codec, profiles: names, hardware: true});
		});
	});
	return out;
};

const rangeKey = (value) => value.trim().toUpperCase().replace(/_/g, '');

// The ranges a codec's profile rules out, and the ones it lists as the only ones it plays (null when it lists none).
const rangeRules = (codecProfiles, codec) => {
	const ruledOut = [];
	let only = null;
	codecProfiles.forEach((p) => {
		if (p.Type !== 'Video' || !csv(p.Codec).includes(codec)) return;
		profiles(p.Conditions).forEach((c) => {
			if (c.Property !== 'VideoRangeType') return;
			const values = String(c.Value).split('|').map(rangeKey);
			if (c.Condition === 'NotEquals') ruledOut.push(...values);
			else if (c.Condition === 'EqualsAny') only = (only || []).concat(values);
		});
	});
	return {ruledOut, only};
};

const allowsRange = (codecProfiles, codec, range) => {
	const {ruledOut, only} = rangeRules(codecProfiles, codec);
	return !ruledOut.includes(rangeKey(range)) && (!only || only.includes(rangeKey(range)));
};

const hdrDetails = (codecProfiles, videoCodecs) => {
	let hdr10 = false;
	let hlg = false;
	let hdr10Plus = false;
	const dolbyVision = [];
	['hevc', 'av1'].forEach((codec) => {
		if (!videoCodecs.includes(codec)) return;
		const allows = (range) => allowsRange(codecProfiles, codec, range);
		hdr10 = hdr10 || allows('HDR10');
		hlg = hlg || allows('HLG');
		hdr10Plus = hdr10Plus || allows('HDR10_PLUS');
		// Silo reads these as profiles the TV shows as Dolby Vision. A TV without it still lists the profile 7 and 8
		// ranges, since their HDR10 base layer plays, so those count only where plain Dolby Vision does.
		if (codec === 'hevc') {
			if (allows('DOVI')) {
				dolbyVision.push(5);
				if (allows('DOVI_WITH_EL')) dolbyVision.push(7);
				if (allows('DOVI_WITH_HDR10')) dolbyVision.push(8);
			}
		} else if (allows('DOVI')) {
			dolbyVision.push(10);
		}
	});
	return {hdr10, hdr10_plus: hdr10Plus, hlg, dolby_vision_profiles: dolbyVision.filter((p, i) => dolbyVision.indexOf(p) === i).sort((a, b) => a - b)};
};

const limits = (codecProfiles, type, property, codec = null) => {
	const out = [];
	codecProfiles.forEach((p) => {
		if (p.Type !== type || profiles(p.ApplyConditions).length) return;
		if (codec && p.Codec && !csv(p.Codec).includes(codec)) return;
		profiles(p.Conditions).forEach((c) => {
			if (c.Property !== property || c.Condition !== 'LessThanEqual') return;
			const limit = parseInt(c.Value, 10);
			if (limit > 0) out.push(limit);
		});
	});
	return out;
};

const maxResolution = (codecProfiles) => {
	const widths = limits(codecProfiles, 'Video', 'Width');
	if (!widths.length) return null;
	const widest = Math.max(...widths);
	if (widest <= 854) return '480p';
	if (widest <= 1280) return '720p';
	if (widest <= 2560) return '1080p';
	if (widest <= 4096) return '2160p';
	return '4320p';
};

const containerKey = (container) => ({mpegts: 'ts', m2ts: 'ts', mts: 'ts', matroska: 'mkv'}[container] || container);

// The channel caps for audio in video on a delivery that can come in these containers. A cap for every codec (the Max
// Audio Channels setting, or the delivery's own `caps`) goes as max_channels, and one for some codecs (Tizen plays PCM
// only in stereo) as max_channels_by_codec, so not every codec drops to stereo. A cap for some containers counts where
// the delivery can be one of them. A server without per-codec caps ignores them, so a codec capped below 5.1 is left
// out of what the delivery plays instead, and Silo converts only that codec.
const channelLimits = (codecProfiles, containers, byCodecSupported, caps = []) => {
	const kinds = containers.map(containerKey);
	const all = caps.slice();
	const byCodec = {};
	codecProfiles.forEach((p) => {
		if (p.Type !== 'VideoAudio' || profiles(p.ApplyConditions).length) return;
		const scope = csv(p.Container).map(containerKey);
		if (scope.length && !scope.some((c) => kinds.includes(c))) return;
		profiles(p.Conditions).forEach((c) => {
			if (c.Property !== 'AudioChannels' || c.Condition !== 'LessThanEqual') return;
			const limit = parseInt(c.Value, 10);
			if (!(limit > 0 && limit <= 64)) return;
			const codecs = csv(p.Codec);
			if (!codecs.length) all.push(limit);
			codecs.forEach((codec) => {
				byCodec[codec] = byCodec[codec] ? Math.min(byCodec[codec], limit) : limit;
			});
		});
	});
	const lowest = all.length ? Math.min(...all) : null;
	const capped = Object.keys(byCodec).length > 0;
	return {
		limits: {
			...(lowest != null ? {max_channels: lowest} : null),
			...(capped && byCodecSupported ? {max_channels_by_codec: byCodec} : null)
		},
		unplayable: capped && !byCodecSupported ? Object.keys(byCodec).filter((codec) => byCodec[codec] < 6) : []
	};
};

const HLS_VIDEO_CODECS = ['h264', 'hevc'];

const SILO_CLAIM_DV8_BASE_LAYER = 'client_dv8_base_layer_fallback_v1';

// What the client does with a Dolby Vision profile 7 original, in Silo's names: shows it as Dolby Vision from the base
// layer and its metadata, or plays the HDR10 base layer alone. Either way the enhancement layer's picture isn't used.
const SILO_FEATURE_CLIENT_TRANSFORMS = 'client_video_transformations_v1';
const clientTransformation = (name, claims) => ({name, executor: 'client', recipe_version: '1', validated_claims: claims});
const SILO_DV7_AS_DOLBY_VISION = clientTransformation('client_dv7_to_dv81', ['profile7_rpu_converted_to_profile81', 'hdr10_base_layer_preserved', 'enhancement_layer_discarded']);
const SILO_DV7_AS_HDR10 = clientTransformation('client_dv7_to_hdr10', ['dolby_vision_metadata_removed', 'hdr10_base_layer_preserved', 'enhancement_layer_discarded']);

// The source container, when known, narrows the original file's container-scoped caps to the file being played.
export const siloCapabilitiesFromDeviceProfile = (deviceProfile = {}, traits = TRAITS, serverFeatures = [], sourceContainer = null) => {
	const directPlay = profiles(deviceProfile.DirectPlayProfiles);
	const codecProfiles = profiles(deviceProfile.CodecProfiles);
	const transcoding = profiles(deviceProfile.TranscodingProfiles);
	const videoDirect = directPlay.filter((p) => (p.Type || 'Video') === 'Video');
	const excluded = excludedVideoCodecs(codecProfiles);
	const videoCodecs = union(videoDirect.map((p) => csv(p.VideoCodec))).filter((c) => !excluded.includes(c));
	const audioCodecs = union(videoDirect.map((p) => csv(p.AudioCodec)));
	const containers = withAliases(union(videoDirect.map((p) => csv(p.Container))));
	const hlsProfiles = transcoding.filter((p) => p.Type === 'Video' && String(p.Protocol).toLowerCase() === 'hls');
	const hlsTargets = union(hlsProfiles.map((p) => csv(p.VideoCodec)));
	const hlsAudio = union(hlsProfiles.map((p) => csv(p.AudioCodec)));
	const hdr = hdrDetails(codecProfiles, videoCodecs);
	const videoDecode = videoDecodeEntries(codecProfiles, videoCodecs);
	const anyHdr = hdr.hdr10 || hdr.hlg || hdr.hdr10_plus || hdr.dolby_vision_profiles.length > 0;
	// Only a TV without Dolby Vision claims the base layer: Silo would otherwise take it over a remux that keeps the
	// Dolby Vision whenever the original file can't carry it. The profile has to let the HDR10 base through, and Silo
	// checks the file is profile 8 with a base layer the TV shows. Where MKV needs dvh1 for Dolby Vision, a file of
	// unknown container counts as MKV.
	const isMkv = (c) => containerKey(c) === 'mkv';
	const mkvWithoutDolbyVision = traits.needsDvh1ForMkvDolbyVision &&
		(!csv(sourceContainer).length || csv(sourceContainer).some(isMkv)) &&
		!videoDirect.some((p) => csv(p.Container).some(isMkv) && csv(p.VideoCodec).includes('dvh1'));
	const serverHas = (feature) => Array.isArray(serverFeatures) && serverFeatures.includes(feature);
	// A client that plays only some base layers claims them on a server that reads which. Without the list Silo takes
	// the claim for every base layer.
	const limitsBaseLayers = Array.isArray(traits.dolbyVision8BaseLayerIds);
	const dolbyVision8BaseLayer = traits.playsDolbyVision8BaseLayer && !hdr.dolby_vision_profiles.includes(8) &&
		(!limitsBaseLayers || serverHas('dv8_base_layer_compatibility_ids_v1')) &&
		!mkvWithoutDolbyVision && videoCodecs.includes('hevc') &&
		['DOVI_WITH_HDR10', 'DOVI_WITH_HDR10_PLUS'].every((range) => allowsRange(codecProfiles, 'hevc', range));
	// A profile 7 file the profile lets through: in Dolby Vision where the display has profile 8, as HDR10 otherwise.
	const dolbyVision7 = traits.playsDolbyVision7Original && videoCodecs.includes('hevc') && allowsRange(codecProfiles, 'hevc', 'DOVI_WITH_EL');
	const originalTransformations = !dolbyVision7 ? []
		: hdr.dolby_vision_profiles.includes(8) ? [SILO_DV7_AS_DOLBY_VISION]
			: hdr.hdr10 ? [SILO_DV7_AS_HDR10] : [];
	const resolution = maxResolution(codecProfiles);
	const byCodecSupported = serverHas('codec_channel_ceilings_v1');
	const baseLayerIds = dolbyVision8BaseLayer && limitsBaseLayers ? traits.dolbyVision8BaseLayerIds : null;
	// What the display shows of what the profile takes.
	const displayHdr = traits.displayShowsHdr10Plus ? hdr : {...hdr, hdr10_plus: false};
	// webOS before 5 plays no fMP4 HLS, and its profile then asks for TS HLS only.
	const tsOnlyHls = traits.playsHlsNatively && hlsProfiles.length > 0 && !hlsProfiles.some((p) => csv(p.Container).some((c) => c === 'mp4' || c === 'fmp4'));
	const mpegtsCopies = (traits.wantsMpegtsHlsCopies || tsOnlyHls) && serverHas('hls_copy_mpegts_v1');
	// Silo packages HEVC encodes, and HEVC copies unless they're asked for in MPEG-TS, as fMP4. A TV that can't play
	// HEVC in fMP4 HLS keeps HEVC out of HLS when the copies would be fMP4 too. Otherwise it sends its HEVC level, which
	// keeps Silo on H.264 encodes, and Silo then also skips HEVC files above that level or with no level tagged.
	const hevcFmp4 = traits.playsHevcFmp4Hls && !tsOnlyHls;
	const hlsVideo = (hlsProfiles.length ? videoCodecs.filter((c) => HLS_VIDEO_CODECS.includes(c) || hlsTargets.includes(c)) : [])
		.filter((c) => hevcFmp4 || mpegtsCopies || c !== 'hevc');
	const hevcLevels = !hevcFmp4 && hlsVideo.includes('hevc') ? limits(codecProfiles, 'Video', 'VideoLevel', 'hevc') : [];
	const hevcLevel = hevcLevels.length ? Math.min(...hevcLevels) : 0;
	if (hevcLevel) {
		const hevc = videoDecode.find((d) => d.codec === 'hevc');
		if (hevc) hevc.levels = [hevcLevel];
		else videoDecode.push({codec: 'hevc', levels: [hevcLevel], hardware: true});
	}

	// The HLS transcoding profile's MaxAudioChannels caps what the server may copy or encode into the stream (Tizen 6,
	// webOS without native HLS 2). Silo reads no max_channels as no cap, so it would copy 7.1 into HLS.
	const hlsChannelCaps = hlsProfiles.map((p) => parseInt(p.MaxAudioChannels, 10)).filter((n) => n > 0 && n <= 64);

	// A delivery's own HDR narrows the display's for that delivery. Silo then removes the Dolby Vision from a remux and
	// keeps the HDR10 under it.
	const remuxHdr = traits.showsDolbyVisionOnlyInOriginal && hdr.dolby_vision_profiles.length ? {...displayHdr, dolby_vision_profiles: []} : null;
	const delivery = ({supported, containers: kinds, scope = kinds, video, audio, subtitles, claims = [], features = [], failureReason, channelCaps, hdrDetails = null, baseLayers = null, transformations = []}) => {
		const channels = channelLimits(codecProfiles, scope, byCodecSupported, channelCaps);
		// An empty list would read as every codec.
		const playable = audio.filter((codec) => !channels.unplayable.includes(codec));
		return {
			enabled: true,
			supported_on_device: supported,
			...(supported ? null : {failure_reason: failureReason}),
			containers: kinds,
			video_codecs: video,
			audio_decode_codecs: playable.length ? playable : audio,
			audio_passthrough_codecs: [],
			...channels.limits,
			...(hdrDetails ? {hdr_details: hdrDetails} : null),
			...(baseLayers ? {dv8_base_layer_compatibility_ids: baseLayers} : null),
			subtitles,
			features,
			auth_header_refresh: false,
			validated_claims: claims,
			transformations
		};
	};
	const sidecarSubtitles = {
		embedded_text: false, sidecar_text: true, ass_styling: traits.drawsAssStyling, embedded_bitmap: false, sidecar_bitmap: false, font_attachments: false
	};
	const originalSubtitles = {
		embedded_text: traits.rendersEmbeddedSubtitles,
		sidecar_text: true,
		ass_styling: traits.drawsAssStyling,
		embedded_bitmap: traits.rendersEmbeddedSubtitles,
		sidecar_bitmap: false,
		font_attachments: traits.rendersEmbeddedSubtitles && traits.loadsFontAttachments
	};
	return {
		displayHdr,
		clientCapabilities: {
			video_evidence: 'declared',
			audio_evidence: 'declared',
			codecs_video: videoCodecs,
			codecs_video_hardware: videoCodecs,
			...(videoDecode.length ? {video_decode: videoDecode} : null),
			codecs_audio: audioCodecs,
			containers,
			...(resolution ? {max_resolution: resolution} : null),
			hdr: anyHdr,
			hdr_details: hdr
		},
		deliveries: {
			original_http: delivery({
				supported: true,
				containers,
				...(csv(sourceContainer).length ? {scope: csv(sourceContainer)} : null),
				video: videoCodecs,
				audio: audioCodecs,
				subtitles: originalSubtitles,
				claims: [
					...(traits.selectsAnyAudioTrack ? ['client_selected_audio_track_v1'] : []),
					...(traits.managesDynamicRange && anyHdr ? ['client_managed_dynamic_range_v1'] : []),
					...(dolbyVision8BaseLayer ? [SILO_CLAIM_DV8_BASE_LAYER] : [])
				],
				baseLayers: baseLayerIds,
				transformations: originalTransformations
			}),
			progressive: delivery({
				supported: traits.playsProgressive,
				failureReason: 'player_has_no_progressive_remux',
				containers: withAliases(['mp4', 'mkv']),
				video: videoCodecs,
				audio: audioCodecs,
				subtitles: sidecarSubtitles,
				hdrDetails: remuxHdr
			}),
			hls: delivery({
				supported: traits.playsHls && hlsVideo.length > 0,
				failureReason: 'player_has_no_hls',
				containers: ['hls'],
				// Silo packages HLS copies as fMP4 (as TS when the client asks for MPEG-TS copies), an H.264 encode as TS and
				// an HEVC encode as fMP4.
				scope: ['ts', 'mp4'],
				video: hlsVideo,
				// Silo converts audio only to AAC. Tizen before 6 leaves AAC out of its TS profile (5.1 AAC in TS crashes it)
				// and caps AAC in TS at stereo, so a TV that direct plays AAC lists it here and gets stereo AAC when the
				// stream must be encoded. A server without per-codec caps can't take that cap, and AAC drops out again.
				audio: hlsAudio.length ? union([hlsAudio, audioCodecs.includes('aac') ? ['aac'] : []]) : ['aac'],
				subtitles: sidecarSubtitles,
				features: [
					...(traits.playsHlsNatively ? ['native_hls_playback_v1'] : []),
					...(mpegtsCopies ? ['hls_copy_mpegts_v1'] : [])
				],
				channelCaps: hlsChannelCaps,
				hdrDetails: remuxHdr
			})
		},
		clientFeatures: [
			'playback_plan_v3',
			...(traits.rendersEmbeddedSubtitles ? ['embedded_subtitles_v1'] : []),
			...(originalTransformations.length ? [SILO_FEATURE_CLIENT_TRANSFORMS] : [])
		]
	};
};

const NO_HDR = {hdr10: false, hdr10_plus: false, hlg: false, dolby_vision_profiles: []};

// Silo plans HDR and Dolby Vision as they are only for a display it's told about exactly. For any other it maps HDR
// down, which a 4K file can't have on a server with 4K transcoding off.
const outputOf = (traits, capabilities) => {
	const hdr = capabilities.displayHdr || capabilities.clientCapabilities?.hdr_details;
	if (!traits.knowsItsDisplay || !hdr) return {hdr_details: NO_HDR, display: {hdr_evidence: 'unknown'}};
	return {hdr_details: hdr, display: {hdr_evidence: 'exact', hdr_types: hdr}};
};

// The device and what it shows.
const siloPlaybackContext = ({platform, traits = TRAITS, appVersion, capabilities}) => ({
	protocol_version: 3,
	form_factor: 'tv',
	app_version: String(appVersion || 'unknown').slice(0, 64),
	device: platform ? {platform: String(platform).slice(0, 32)} : {},
	output: outputOf(traits, capabilities),
	deliveries: capabilities.deliveries
});

// The file's own subtitle stream indexes in Silo's combined order: the external ones first, then the file's, each by
// position. The ones Silo keeps beside the file come after these.
const siloSubtitleOrder = (source) => {
	if (!source) return [];
	const ordinal = (s) => {
		const track = siloTrackForStreamIndex(source, s.Index);
		return track ? track.ordinal : Infinity;
	};
	const streams = (source.MediaStreams || []).filter((s) => s.Type === 'Subtitle' && typeof s.Index === 'number' && !isSiloStoredStream(s))
		.map((s, i) => ({s, i}))
		.sort((a, b) => (ordinal(a.s) - ordinal(b.s)) || (a.i - b.i))
		.map(({s}) => s);
	return streams.filter((s) => s.IsExternal === true).map((s) => s.Index)
		.concat(streams.filter((s) => s.IsExternal !== true).map((s) => s.Index));
};

export const siloSubtitleCombinedIndex = (source, index) => {
	if (index == null || index < 0) return null;
	const at = siloSubtitleOrder(source).indexOf(index);
	return at < 0 ? null : at;
};

// Silo's combined subtitle index to the app's stream index, including downloaded subtitles the plan adds.
const siloSubtitleIndexByCombined = (plan, source) => {
	const byCombined = {};
	siloSubtitleOrder(source).forEach((index, i) => {
		byCombined[i] = index;
	});
	let next = siloNextStreamIndex(source);
	(plan?.subtitle?.inventory || []).forEach((entry) => {
		if (!entry || entry.source !== 'downloaded' || typeof entry.combined_index !== 'number' || byCombined[entry.combined_index] != null) return;
		byCombined[entry.combined_index] = next++;
	});
	return byCombined;
};

// The plan's stream address on this server, with the access token added to Silo's media routes for a player that
// can't send headers. Older plans named the v1 stream routes.
const siloPlanUrl = (baseUrl, url) => {
	const path = String(url || '').replace(/^(?:\/api\/v1)?\/(?=stream\/|playback\/transcode\/)/, '/api/v2/');
	return resolveSiloUrl(path, baseUrl);
};

const sameOrigin = (a, b) => {
	const origin = (url) => (/^(https?:\/\/[^/?#]+)/i.exec(url || '') || [])[1]?.toLowerCase();
	return Boolean(origin(a)) && origin(a) === origin(b);
};

const siloAuthorizeUrl = (url, baseUrl, accessToken, allMedia = true) => {
	if (!accessToken || !url || !sameOrigin(url, baseUrl)) return url;
	const path = url.replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0];
	const media = path.includes('/api/v2/stream/') || (allMedia && path.includes('/api/v2/playback/'));
	if (!media || /[?&]token=/.test(url)) return url;
	const hash = url.indexOf('#');
	const head = hash < 0 ? url : url.slice(0, hash);
	const tail = hash < 0 ? '' : url.slice(hash);
	return `${head}${head.includes('?') ? '&' : '?'}token=${encodeURIComponent(accessToken)}${tail}`;
};

const SIDECAR_FORMATS = [['.vtt', 'vtt'], ['.ass', 'ass'], ['.ssa', 'ssa'], ['.srt', 'srt']];
const sidecarFormat = (url) => {
	const path = String(url).split(/[?#]/)[0].toLowerCase();
	const found = SIDECAR_FORMATS.find(([ext]) => path.endsWith(ext));
	return found ? found[1] : null;
};

// The file's streams with the plan's subtitles: downloaded ones added, the ones Silo serves as sidecars given their
// address (and a format the app can parse), and a burned-in one marked so.
const siloPlanStreams = ({plan, source, baseUrl, accessToken}) => {
	const subtitle = plan?.subtitle || {};
	const inventory = (subtitle.inventory || []).filter((e) => e && typeof e === 'object');
	// The plan's inventory says which downloaded ones there are now.
	const streams = (source?.MediaStreams || []).filter((s) => !isSiloStoredStream(s)).map((s) => ({...s}));
	const byCombined = siloSubtitleIndexByCombined(plan, source);
	const own = siloSubtitleOrder(source);
	inventory.forEach((entry) => {
		const index = typeof entry.combined_index === 'number' ? byCombined[entry.combined_index] : null;
		if (index == null || own.includes(index)) return;
		streams.push(siloAddedSubtitleStream({
			index, codec: entry.codec, language: entry.language, label: entry.label, forced: entry.forced === true, hearingImpaired: entry.hearing_impaired === true
		}));
	});
	let selected = null;
	if (subtitle.mode === 'off') {
		selected = -1;
	} else {
		const match = /:subtitle:(\d+)$/.exec(typeof subtitle.track_id === 'string' ? subtitle.track_id : '');
		selected = match ? byCombined[parseInt(match[1], 10)] : null;
		if (subtitle.mode === 'burn_in' && selected != null) {
			streams.forEach((s) => {
				if (s.Type === 'Subtitle' && s.Index === selected) s.DeliveryMethod = 'Encode';
			});
		}
	}
	inventory.forEach((entry) => {
		const index = typeof entry.combined_index === 'number' ? byCombined[entry.combined_index] : null;
		// Silo syncs a downloaded or sidecar track to the audio, however it's delivered (burned in too).
		if (index != null && typeof entry.sync_key === 'string' && entry.sync_key) {
			const keyed = streams.find((s) => s.Type === 'Subtitle' && s.Index === index);
			if (keyed) keyed.SiloSyncKey = entry.sync_key;
		}
		if (typeof entry.url !== 'string' || !entry.url || index == null || entry.delivery !== 'sidecar') return;
		const format = sidecarFormat(entry.url);
		if (!format) return;
		const stream = streams.find((s) => s.Type === 'Subtitle' && s.Index === index);
		if (!stream) return;
		stream.DeliveryMethod = 'External';
		stream.DeliveryUrl = siloAuthorizeUrl(siloPlanUrl(baseUrl, entry.url), baseUrl, accessToken);
		stream.IsExternalUrl = true;
		// The sidecar's own format is what the app parses, whatever the file holds.
		stream.SiloSidecarCodec = format;
		if (format === 'vtt' || format === 'srt') stream.Codec = format === 'vtt' ? 'webvtt' : 'subrip';
	});
	return {streams, selected};
};

const PLAY_METHODS = {original_http: 'DirectPlay', server_remux_progressive: 'DirectStream', server_remux_hls: 'DirectStream'};
const siloPlayMethod = (delivery) => PLAY_METHODS[delivery] || 'Transcode';

const DECISION_REASONS = {
	container_normalization: 'ContainerNotSupported',
	hls_packaging_required: 'ContainerNotSupported',
	audio_adaptation: 'AudioCodecNotSupported',
	hls_audio_adaptation: 'AudioCodecNotSupported',
	subtitle_burn_in_required: 'SubtitleCodecNotSupported',
	client_dv7_to_dv81: 'VideoRangeTypeNotSupported',
	client_dv7_to_hdr10: 'VideoRangeTypeNotSupported',
	client_dv8_base_layer: 'VideoRangeTypeNotSupported',
	evidence_insufficient_for_direct: 'VideoCodecNotSupported',
	quality_device_limit: 'VideoResolutionNotSupported',
	quality_bandwidth_limit: 'ContainerBitrateExceedsLimit',
	quality_bandwidth_cap: 'ContainerBitrateExceedsLimit',
	quality_metered_limit: 'ContainerBitrateExceedsLimit',
	quality_fixed_rung: 'ContainerBitrateExceedsLimit'
};
const WARNING_REASONS = {
	audio_converted: 'AudioCodecNotSupported',
	hdr_tone_mapped: 'VideoRangeTypeNotSupported',
	dolby_vision_removed: 'VideoRangeTypeNotSupported',
	subtitle_burn_in: 'SubtitleCodecNotSupported',
	bandwidth_cap_applied: 'ContainerBitrateExceedsLimit'
};

const ORIGINAL_WITHOUT_DOLBY_VISION = ['client_dv8_base_layer', 'client_dv7_to_hdr10'];

const siloTranscodeReasons = (plan) => {
	// The original file shown through its HDR10 base layer, without the Dolby Vision.
	if (plan?.delivery === 'original_http') return ORIGINAL_WITHOUT_DOLBY_VISION.includes(plan.decision_reason) ? [DECISION_REASONS[plan.decision_reason]] : [];
	const reasons = [];
	const add = (reason) => {
		if (reason && !reasons.includes(reason)) reasons.push(reason);
	};
	add(DECISION_REASONS[plan?.decision_reason]);
	(plan?.degradation_warnings || []).forEach((w) => add(w && WARNING_REASONS[w.code]));
	return reasons;
};

// The plan's file as a MediaSource the player reads: what Silo decided, the stream address, and the plan's tracks.
const siloPlanToMediaSource = ({plan, source, baseUrl, accessToken}) => {
	const stream = plan.stream || {};
	const timeline = plan.timeline || {};
	const delivery = plan.delivery;
	const playMethod = siloPlayMethod(delivery);
	const url = siloAuthorizeUrl(siloPlanUrl(baseUrl, stream.url), baseUrl, accessToken);
	const {streams, selected} = siloPlanStreams({plan, source, baseUrl, accessToken});
	const audio = plan.selected_tracks?.audio;
	const selectedAudio = audio && typeof audio.index === 'number' && source ? siloStreamIndexForTrack(source, 'audio', audio.index) : null;
	const container = stream.container || plan.source?.container || source?.Container;
	const hls = stream.protocol === 'hls' || /\.m3u8(\?|$)/i.test(String(stream.url || ''));
	const offset = typeof timeline.timeline_offset_seconds === 'number' && timeline.timeline_offset_seconds > 0 ? timeline.timeline_offset_seconds : 0;
	const bitrate = plan.source?.bitrate_kbps;
	const reasons = siloTranscodeReasons(plan);
	return {
		...(source || {}),
		Id: String(plan.effective_media_file_id != null ? plan.effective_media_file_id : (source?.Id || '')),
		...(container ? {Container: container} : null),
		MediaStreams: streams,
		SupportsDirectPlay: playMethod === 'DirectPlay',
		SupportsDirectStream: playMethod === 'DirectStream',
		SupportsTranscoding: playMethod !== 'DirectPlay',
		// Path stays the file's, for Playback Info; the player plays SiloStreamUrl whatever the method.
		...(playMethod === 'DirectStream' ? {DirectStreamUrl: url} : null),
		...(playMethod !== 'DirectPlay' ? {
			TranscodingUrl: url,
			TranscodingSubProtocol: hls ? 'hls' : 'http',
			TranscodingContainer: hls ? 'ts' : container
		} : null),
		// A direct play that leaves the file's Dolby Vision out says so.
		...(playMethod !== 'DirectPlay' || reasons.length ? {TranscodeReasons: reasons} : null),
		...(selectedAudio != null ? {DefaultAudioStreamIndex: selectedAudio} : null),
		DefaultSubtitleStreamIndex: selected != null ? selected : (source?.DefaultSubtitleStreamIndex != null ? source.DefaultSubtitleStreamIndex : -1),
		...(typeof bitrate === 'number' && bitrate > 0 ? {Bitrate: Math.round(bitrate * 1000)} : null),
		SiloStreamUrl: url,
		SiloStreamMimeType: stream.mime_type || null,
		SiloDelivery: delivery,
		// Where the stream starts in the title, and whether it can be seeked anywhere or a seek goes back to Silo.
		SiloTimelineOffsetTicks: Math.round(offset * TICKS_PER_SECOND),
		SiloSeeksThroughServer: timeline.can_seek_anywhere === false
	};
};

const refusal = (decision) => {
	const terminal = decision?.terminal || {};
	const reason = terminal.reason || String(decision?.outcome);
	const message = typeof terminal.message === 'string' && terminal.message.trim() ? terminal.message.trim() : `Silo can't play this item (${reason}).`;
	return Object.assign(new Error(message), {siloRefused: true, reason, retryable: terminal.retryable === true});
};

// Network trouble, a timeout, a busy or failing server are worth asking again, waiting longer each time.
const retryableStart = (err) => !err.status ? !err.cancelled : (err.status === 408 || err.status === 429 || err.status >= 500);
const sessionGone = (err) => err.status === 404 || err.status === 410;
const installationChanged = (err) => err.status === 409 && err.code === 'installation_changed';
// An admin ended the session from Silo's dashboard. Silo's other 410, client_upgrade_required, is a retired API.
const endedByAdmin = (err) => err.status === 410 && err.code === 'playback_session_ended';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const sendWithRetries = async (send, budgetMs, retryable, wait = sleep) => {
	const deadline = Date.now() + budgetMs;
	let delay = 1000;
	for (;;) {
		try {
			// eslint-disable-next-line no-await-in-loop
			return await send();
		} catch (err) {
			if (!retryable(err) || deadline - Date.now() <= delay) throw err;
			// eslint-disable-next-line no-await-in-loop
			await wait(delay);
			if (delay < 8000) delay *= 2;
		}
	}
};

export const SILO_PLAYBACK_UNAVAILABLE = "Playback isn't available on this Silo server.";
export const SILO_PLAYBACK_UPGRADE_REQUIRED = 'This Silo server needs a newer version of Moonfin to play.';
export const SILO_PLAYBACK_ENDED_ON_SERVER = 'Playback was ended on the Silo server.';

// What a request for a session an admin ended rejects with, naming the item.
export const siloEndedOnServer = (itemId) => Object.assign(new Error(SILO_PLAYBACK_ENDED_ON_SERVER), {siloRefused: true, reason: 'playback_session_ended', itemId});
const upgradeRequired = () => Object.assign(new Error(SILO_PLAYBACK_UPGRADE_REQUIRED), {siloRefused: true, reason: 'client_upgrade_required'});

/**
 * `call(path, options)` sends as the signed-in profile, and `getItem(itemId, fileId)` reads a title with its files.
 * `getAccessToken()` is the account's current token, for the stream addresses, and `freshenStreamAuth()` refreshes one
 * past a tenth of its life before a plan's stream is handed out. `onPlaying(itemId, fileId,
 * runTimeSeconds, source)` hears which file each plan plays, whose markers and tracks the player then uses.
 */
export const createSiloPlayback = ({call, getBaseUrl, getUserId, getAccessToken, freshenStreamAuth = async () => {}, getDeviceInfo, getCapabilities = async () => null, platform, getItem, getStoredSubtitles = async () => [], onPlaying, onSessionPlaying, onSessionEnded, wait = sleep}) => {
	const sessions = {};

	// What the playback control lane needs of a session: who it is, and whether it still plays.
	const laneOf = (session) => ({
		sessionId: session.sessionId,
		installationId: session.installationId,
		live: () => sessions[session.sessionId] === session && !session.ended && !session.stopping,
		// An admin's terminate already ended it on Silo, so the player's stop sends nothing more.
		retire: () => {
			session.ended = true;
		}
	});
	let capabilities = null;

	const readCapabilities = (refresh = false) => {
		if (refresh || !capabilities || Date.now() - capabilities.at > 60000) {
			const value = call('/api/v2/playback/capabilities');
			capabilities = {at: Date.now(), value};
			value.catch(() => {
				if (capabilities?.value === value) capabilities = null;
			});
		}
		return capabilities.value;
	};

	const playable = async (refresh = false) => {
		const caps = await readCapabilities(refresh);
		const ok = caps?.state === 'available' && caps.allowed === true && (caps.protocol_versions || []).includes(3) &&
			typeof caps.installation_id === 'string' && caps.installation_id.trim();
		if (!ok) throw Object.assign(new Error(SILO_PLAYBACK_UNAVAILABLE), {siloRefused: true, reason: caps?.state || 'unavailable'});
		return {installationId: caps.installation_id.trim(), features: caps.features || []};
	};

	// The file to play: the one asked for, else the title's default, read with its tracks when the item came without.
	// It's explicit, so Silo plays no other version, when it was picked (on Details or by a Watch Party room) or it
	// isn't the default. A picked file stays explicit when its title couldn't be read.
	const fileOf = async (itemId, mediaSourceId, item, picked = false) => {
		const pick = (list, id) => (id ? list.find((s) => String(s.Id) === String(id)) : list[0]) || null;
		let sources = item?.MediaSources || [];
		let source = pick(sources, mediaSourceId);
		if (!source || !(source[SILO_TRACKS_KEY] || []).length) {
			try {
				const full = await getItem(itemId, mediaSourceId);
				sources = full?.MediaSources || [];
				source = pick(sources, mediaSourceId) || source;
			} catch {
				// An extra has no catalog page of its own, so its file id is enough.
			}
		}
		const fileId = source ? String(source.Id) : (mediaSourceId || item?._silo?.file_id);
		if (fileId == null) throw new Error(`Silo item ${itemId} has no file to play`);
		return {fileId: String(fileId), source, sources, explicit: picked ? sources.length !== 1 : sources.length > 1 && String(sources[0].Id) !== String(fileId)};
	};

	const kbps = (bitsPerSecond) => (bitsPerSecond > 0 ? Math.min(Math.max(Math.round(bitsPerSecond / 1000), 100), 1000000) : null);
	const startSeconds = (ticks) => (ticks > 0 ? Math.min(ticks / TICKS_PER_SECOND, 31536000) : 0);

	const asPlaybackInfo = (session) => {
		const source = siloPlanToMediaSource({
			plan: session.plan,
			source: session.source,
			baseUrl: getBaseUrl(),
			accessToken: getAccessToken()
		});
		return {PlaySessionId: session.sessionId, MediaSources: [source]};
	};

	// The tracks the plan plays, which a later ask is compared with: one that names no track, or the one already
	// playing, changes none.
	const playingTracks = (session, info) => {
		const ticks = session.source?.RunTimeTicks;
		if (onPlaying) onPlaying(session.itemId, info.MediaSources[0].Id, ticks > 0 ? ticks / TICKS_PER_SECOND : null, session.source);
		session.audioStreamIndex = info.MediaSources[0].DefaultAudioStreamIndex;
		session.playingAudioStreamIndex = session.audioStreamIndex;
		session.subtitleStreamIndex = info.MediaSources[0].DefaultSubtitleStreamIndex;
		return info;
	};

	// The file a plan plays when Silo picked another version than the one asked for.
	const sourceOfPlan = async (plan, itemId, knownId, known, sources = []) => {
		const effective = plan.effective_media_file_id != null ? String(plan.effective_media_file_id) : null;
		if (!effective || effective === String(knownId)) return known;
		const listed = sources.find((s) => String(s.Id) === effective);
		if (listed && (listed[SILO_TRACKS_KEY] || []).length) return listed;
		try {
			const full = await getItem(itemId, effective);
			return (full?.MediaSources || []).find((s) => String(s.Id) === effective) || listed || known;
		} catch {
			return listed || known;
		}
	};

	// Silo's combined index of a subtitle it keeps beside the file, which no session's plan has listed yet.
	const storedCombinedIndex = async (source, fileId, index) => {
		const at = (source?.[SILO_TRACKS_KEY] || []).length && index != null ? index - siloNextStreamIndex(source) : -1;
		if (at < 0 || String(source.Id) !== String(fileId)) return null;
		return at < (await getStoredSubtitles(fileId)).length ? siloSubtitleOrder(source).length + at : null;
	};

	const start = async (itemId, body, item, preview = false) => {
		const profileId = getUserId();
		if (!profileId) throw new Error('Silo playback needs the profile it plays as');
		const file = await fileOf(itemId, body.MediaSourceId, item, body.PinVersion === true);
		let server = await playable();
		const device = READS_CAPABILITIES.includes(platform) ? await Promise.resolve().then(getCapabilities).catch(() => null) : null;
		const audioTrack = file.source && body.AudioStreamIndex != null && body.AudioStreamIndex >= 0
			? siloTrackForStreamIndex(file.source, body.AudioStreamIndex) : null;
		const subtitle = siloSubtitleCombinedIndex(file.source, body.SubtitleStreamIndex) ??
			await storedCombinedIndex(file.source, file.fileId, body.SubtitleStreamIndex);
		const startBody = ({installationId, features}) => {
			const traits = siloTraitsFor(platform, device);
			const caps = siloCapabilitiesFromDeviceProfile(body.DeviceProfile || {}, traits, features, file.source?.Container);
			// The player's fallback starts a new session with direct play off, after the original file failed to play
			// here, and a setting can have it off for every title. The TV can also refuse the asked track from the
			// file. Without this Silo plans the original file anyway.
			if ((body.EnableDirectPlay === false || body.DirectPlayFailed === true || (body.AudioNotNative === true && body.AudioStreamIndex != null)) && caps.deliveries?.original_http) {
				// Silo takes no client transformation on a delivery that is off.
				caps.deliveries.original_http = {...caps.deliveries.original_http, enabled: false, transformations: []};
			}
			const context = siloPlaybackContext({platform, traits, appVersion: getDeviceInfo().appVersion, capabilities: caps});
			return {
				protocol_version: 3,
				client_features: caps.clientFeatures,
				file_id: file.fileId,
				profile_id: profileId,
				playback_attempt_id: siloNewUuid(),
				installation_id: installationId,
				quality_preference: 'auto',
				// Styled ASS is drawn here, but a sidecar's fonts can't be fetched, so a simpler rendering is fine.
				subtitle_fidelity_preference: 'compatible',
				metered: false,
				client_capabilities: caps.clientCapabilities,
				client_playback_context: context,
				start_position: startSeconds(body.StartTimeTicks),
				...(audioTrack && audioTrack.kind === 'audio' ? {audio_track_index: audioTrack.ordinal} : null),
				...(subtitle != null ? {subtitle_track_index: subtitle} : null),
				...(kbps(body.MaxStreamingBitrate) ? {bandwidth_cap_kbps: kbps(body.MaxStreamingBitrate)} : null),
				// A version the viewer picked plays as that version.
				...(file.explicit && features.includes('fixed_media_file_v1') ? {allow_alternate_versions: false} : null)
			};
		};
		const send = (startRequest) => sendWithRetries(
			() => call('/api/v2/playback/start', {method: 'POST', body: startRequest, timeoutMs: START_TIMEOUT_MS}),
			START_RETRY_BUDGET_MS, retryableStart, wait
		);
		let sent = startBody(server);
		let decision;
		try {
			decision = await send(sent);
		} catch (err) {
			if (isClientUpgradeRequired(err)) throw upgradeRequired();
			if (!installationChanged(err)) throw err;
			// The server was reset or replaced since its capabilities were read: start again under the new one.
			server = await playable(true);
			sent = startBody(server);
			decision = await send(sent);
		}
		const plan = decision?.playback_plan;
		const sessionId = decision?.session_id || plan?.session_id;
		if (decision?.outcome !== 'playable' || !plan || typeof sessionId !== 'string') throw refusal(decision);
		const session = {
			sessionId,
			attemptId: sent.playback_attempt_id,
			installationId: server.installationId,
			itemId,
			plan,
			startBody: sent,
			source: await sourceOfPlan(plan, itemId, file.fileId, file.source, file.sources),
			sequence: 0,
			stopId: siloNewUuid(),
			ended: false,
			planAttemptId: siloNewUuid(),
			attemptedPlanKeys: [],
			offOriginal: false,
			recoveries: 0,
			bandwidthCapKbps: sent.bandwidth_cap_kbps || null
		};
		if (preview) {
			stop(session, 0).catch(() => {}); // eslint-disable-line no-use-before-define
			return asPlaybackInfo(session);
		}
		// A session Silo retired for this title is replaced, and the player never stops it under its old id.
		Object.keys(sessions).filter((id) => id !== sessionId && sessions[id].itemId === itemId && sessions[id].ended).forEach((id) => {
			delete sessions[id];
			if (onSessionEnded) onSessionEnded(id);
		});
		sessions[sessionId] = session;
		await freshenStreamAuth();
		return playingTracks(session, asPlaybackInfo(session));
	};

	const selectedTracks = (plan) => {
		const out = {};
		['audio', 'subtitle'].forEach((kind) => {
			if (plan.selected_tracks && plan.selected_tracks[kind]) out[kind] = {...plan.selected_tracks[kind]};
		});
		return out;
	};

	// A new request for the title already playing changes the session's plan: another track, a quality, or the place
	// to start from.
	const replan = async (session, body) => {
		const planSubtitle = () => {
			const byCombined = siloSubtitleIndexByCombined(session.plan, session.source);
			const key = Object.keys(byCombined).find((k) => byCombined[k] === body.SubtitleStreamIndex);
			return key == null ? null : parseInt(key, 10);
		};
		let newSubtitle = null;
		if (body.SubtitleStreamIndex >= 0 && body.SubtitleStreamIndex !== session.subtitleStreamIndex && planSubtitle() == null) {
			// Downloaded while the session plays, so its plan doesn't list it.
			newSubtitle = await storedCombinedIndex(session.source, session.plan.effective_media_file_id, body.SubtitleStreamIndex);
			if (session.ended || session.stopping) throw new Error(`The Silo session for ${session.itemId} ended`);
		}
		const plan = session.plan;
		const changes = (asked, playing) => asked != null && asked !== playing;
		const direct = plan.delivery === 'original_http';
		const playing = session.playingAudioStreamIndex;
		// The track the player plays is the plan's, or on the original file one the player switched to itself and
		// sets again after a reload. Asking for another one changes the audio.
		const audioChange = changes(body.AudioStreamIndex, session.playingAudioStreamIndex);
		const offPlan = changes(body.AudioStreamIndex, session.audioStreamIndex);
		// The stream failed here, whatever its delivery, or the TV can't play the plan's own track from the original
		// file, so Silo tries something else.
		const failure = body.PlaybackFailed === true
			|| (direct && (body.DirectPlayFailed === true || (body.AudioNotNative === true && body.AudioStreamIndex != null && !offPlan)));
		const trackChange = !failure && (audioChange || changes(body.SubtitleStreamIndex, session.subtitleStreamIndex));
		const qualityChange = !failure && !trackChange && kbps(body.MaxStreamingBitrate) !== session.bandwidthCapKbps;
		let operation = 'seek_reanchor';
		if (failure) operation = 'failure_recovery';
		else if (trackChange) operation = 'track_change';
		else if (qualityChange) operation = 'quality_change';
		if (qualityChange) session.bandwidthCapKbps = kbps(body.MaxStreamingBitrate);
		if (failure) {
			if (typeof plan.plan_attempt_key === 'string' && !session.attemptedPlanKeys.includes(plan.plan_attempt_key)) {
				session.attemptedPlanKeys.push(plan.plan_attempt_key);
				if (session.attemptedPlanKeys.length > 16) session.attemptedPlanKeys.shift();
			}
			session.recoveries++;
		}
		const fileId = String(plan.effective_media_file_id);
		const tracks = selectedTracks(plan);
		// A new route carries the track asked for, which on the original file can be one the player switched to
		// itself. A reanchor keeps the route, and the player sets that track again.
		if (offPlan && operation !== 'seek_reanchor') {
			const audio = session.source && body.AudioStreamIndex != null ? siloTrackForStreamIndex(session.source, body.AudioStreamIndex) : null;
			if (audio && audio.kind === 'audio') tracks.audio = {id: `file:${fileId}:audio:${audio.ordinal}`, index: audio.ordinal};
		}
		// A failure keeps the subtitle the viewer has, and only a track change can turn it off.
		if (trackChange || failure) {
			if (body.SubtitleStreamIndex === -1) {
				if (trackChange) delete tracks.subtitle;
			} else if (body.SubtitleStreamIndex != null) {
				const combined = newSubtitle ?? planSubtitle();
				if (combined != null) tracks.subtitle = {id: `file:${fileId}:subtitle:${combined}`, index: combined};
			}
		}
		const first = session.startBody;
		// An original file that failed, or a track the TV refused from it, keeps Silo off the file for the rest of the
		// session, as it does for a session started that way.
		if ((failure && direct) || (body.AudioNotNative === true && body.AudioStreamIndex != null)) session.offOriginal = true;
		const deliveries = first.client_playback_context?.deliveries;
		const original = deliveries?.original_http;
		// A failed original file can be a Dolby Vision base layer the TV did not show after all, so the claim goes, and
		// so does what the client said it does with a profile 7 file.
		const context = original && (session.offOriginal || session.recoveries > 0)
			? {...first.client_playback_context, deliveries: {...deliveries, original_http: {
				...original,
				...(session.offOriginal ? {enabled: false} : null),
				...(Array.isArray(original.validated_claims)
					? {validated_claims: original.validated_claims.filter((c) => c !== SILO_CLAIM_DV8_BASE_LAYER)} : null),
				...(Array.isArray(original.transformations) && original.transformations.length ? {transformations: []} : null)
			}}}
			: first.client_playback_context;
		const sent = {
			protocol_version: 3,
			client_features: first.client_features,
			operation,
			playback_attempt_id: session.attemptId,
			replan_request_id: siloNewUuid(),
			failed_plan_id: plan.plan_id,
			plan_attempt_id: session.planAttemptId,
			plan_attempt_key: plan.plan_attempt_key,
			attempted_plan_keys: session.attemptedPlanKeys.slice(),
			attempt_count: failure ? Math.min(Math.max(session.recoveries, 1), 8) : 1,
			quality_preference: first.quality_preference || 'auto',
			position_seconds: startSeconds(body.StartTimeTicks),
			metered: first.metered || false,
			selected_tracks: tracks,
			client_capabilities: first.client_capabilities,
			client_playback_context: context,
			installation_id: session.installationId,
			...(failure ? {failure: {classification: 'playback_error'}} : null),
			...(session.bandwidthCapKbps ? {bandwidth_cap_kbps: session.bandwidthCapKbps} : null)
		};
		let decision;
		try {
			decision = await sendWithRetries(
				() => call(`/api/v2/playback/${encodeURIComponent(session.sessionId)}/replan`, {method: 'POST', body: sent, timeoutMs: START_TIMEOUT_MS}),
				REPLAN_RETRY_BUDGET_MS,
				(err) => retryableStart(err) || (err.status === 409 && err.code === 'replan_in_progress'),
				wait
			);
		} catch (err) {
			if (endedByAdmin(err)) {
				session.ended = true;
				throw siloEndedOnServer(session.itemId);
			}
			if (sessionGone(err) || installationChanged(err)) session.ended = true;
			if (isClientUpgradeRequired(err)) throw upgradeRequired();
			throw err;
		}
		const next = decision?.playback_plan;
		if (decision?.outcome !== 'playable' || !next) throw refusal(decision);
		session.source = await sourceOfPlan(next, session.itemId, session.source?.Id, session.source);
		session.plan = next;
		session.planAttemptId = siloNewUuid();
		// A lane given up on gets another try.
		if (onSessionPlaying) onSessionPlaying(laneOf(session));
		await freshenStreamAuth();
		const noted = session.playingAudioStreamIndex;
		const info = playingTracks(session, asPlaybackInfo(session));
		// A track the player switched to itself while Silo answered is still the one on. Otherwise a reanchor that stays
		// on the same original file plays the track the player asked with, which it sets again.
		const sameFile = next.delivery === 'original_http' && String(next.effective_media_file_id) === fileId;
		if (sameFile && direct && noted !== playing) session.playingAudioStreamIndex = noted;
		else if (operation === 'seek_reanchor' && sameFile && body.AudioStreamIndex != null) session.playingAudioStreamIndex = body.AudioStreamIndex;
		return info;
	};

	const liveSessionOf = (itemId) => Object.keys(sessions).map((id) => sessions[id]).find((s) => s.itemId === itemId && !s.ended && !s.stopping);

	// A sample Silo refuses because an admin ended the session is the player's to act on. One for a session that
	// expired, or that Silo no longer knows, ends it quietly and the next request starts a new one.
	const ends = (err, session) => {
		if (endedByAdmin(err)) {
			session.ended = true;
			throw siloEndedOnServer(session.itemId);
		}
		if (sessionGone(err) || installationChanged(err)) {
			session.ended = true;
			return true;
		}
		return false;
	};

	const stop = async (session, positionTicks) => {
		const sample = positionTicks > 0 || session.sequence > 0;
		const sent = {
			installation_id: session.installationId,
			stop_id: session.stopId,
			...(sample ? {sequence: ++session.sequence, position: Math.max(positionTicks || 0, 0) / TICKS_PER_SECOND, is_paused: false} : null)
		};
		const path = `/api/v2/playback/${encodeURIComponent(session.sessionId)}`;
		try {
			const answer = await sendWithRetries(
				() => call(path, {method: 'DELETE', body: sent}),
				STOP_RETRY_BUDGET_MS, retryableStart, wait
			);
			// Another stop got there first. Only an admin's makes a sample answer 410 playback_session_ended (an expiry
			// or Silo's own abort answers 404), and a caller about to start the title again mustn't undo it.
			if (typeof answer?.stop_id === 'string' && answer.stop_id !== session.stopId) {
				const probe = await call(`${path}/progress`, {method: 'POST', body: {
					installation_id: session.installationId, sequence: session.sequence + 1, position: sent.position || 0, is_paused: false
				}}).then(() => null, (err) => err);
				if (probe && endedByAdmin(probe)) return {endedOnServer: true};
			}
			return null;
		} catch (err) {
			if (endedByAdmin(err)) return {endedOnServer: true};
			if (!sessionGone(err)) throw err;
			return null;
		} finally {
			session.ended = true;
			delete sessions[session.sessionId];
			if (onSessionEnded) onSessionEnded(session.sessionId);
		}
	};

	return {
		// Silo's plan for the title, or a new plan for the one already playing.
		getPlaybackInfo: (itemId, body = {}, item = null) => {
			const live = liveSessionOf(itemId);
			return live ? replan(live, body) : start(itemId, body, item);
		},

		// What Play would get, for the details screen. Silo only answers inside a session, so it's ended right away.
		previewPlaybackInfo: (itemId, body = {}, item = null) => start(itemId, body, item, true),

		// Silo opens the session when the start answers, so there's nothing to say at the start. Its playback control
		// lane opens now, after playback started, so nothing waits on it.
		reportPlaybackStart: async (info) => {
			const session = sessions[info?.PlaySessionId];
			if (session && !session.ended && !session.stopping && onSessionPlaying) onSessionPlaying(laneOf(session));
			return null;
		},

		// One sample: where the title is (the stream's position plus where it starts), paused or not, numbered. A
		// sample Silo already has under its number goes once more under the next one. A session Silo ended takes no more.
		reportPlaybackProgress: async (info) => {
			const session = sessions[info?.PlaySessionId];
			if (!session || session.ended || session.stopping) return null;
			const sample = () => ({
				installation_id: session.installationId,
				sequence: ++session.sequence,
				position: Math.max(info.PositionTicks || 0, 0) / TICKS_PER_SECOND,
				is_paused: info.IsPaused === true
			});
			const path = `/api/v2/playback/${encodeURIComponent(session.sessionId)}/progress`;
			try {
				return await call(path, {method: 'POST', body: sample()});
			} catch (err) {
				if (err.status === 409 && err.code === 'progress_conflict') {
					try {
						return await call(path, {method: 'POST', body: sample()});
					} catch (retryErr) {
						if (!ends(retryErr, session)) throw retryErr;
						return null;
					}
				}
				if (!ends(err, session)) throw err;
				return null;
			}
		},

		// The player switched the original file to another of its tracks itself.
		noteAudioPlaying: (playSessionId, streamIndex) => {
			const session = sessions[playSessionId];
			if (session) session.playingAudioStreamIndex = streamIndex;
		},
		reportPlaybackStopped: (info) => {
			const session = sessions[info?.PlaySessionId];
			if (!session) return Promise.resolve(null);
			if (session.stopping) return session.stopping;
			if (session.ended) {
				delete sessions[session.sessionId];
				if (onSessionEnded) onSessionEnded(session.sessionId);
				return Promise.resolve(null);
			}
			session.stopping = stop(session, info.PositionTicks);
			return session.stopping;
		},

		// Silo ends a session's transcode with its stop, and has no live streams to close.
		stopActiveEncodings: async () => null,
		closeLiveStream: async () => null
	};
};
