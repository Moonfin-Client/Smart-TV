// Facts about an item that the detail screen reads off its media source, plus the small
// lists that decide which actions an item type is allowed to offer.

import $L from '../../services/i18n.js';

import {getImageUrl, videoResolutionLabel} from '../../utils/helpers';
import {isKidsMode} from '../../utils/kidsMode';
import {isSeerrOnlyItem} from '../../utils/seerrTarget';
import {videoRangeBadges} from '../../utils/videoRange';

// Caps that match the mobile clients, so a title forced down on one device looks the
// same on the others. The server transcodes to fit whichever is chosen.
export const TRANSCODE_QUALITIES = [
	{bitrate: 4000000, label: () => $L('High Quality (1080p)')},
	{bitrate: 2000000, label: () => $L('Medium Quality (720p)')},
	{bitrate: 1000000, label: () => $L('Low Quality (480p)')}
];

// Item types a Jellyfin/Emby collection will accept as a member.
export const COLLECTION_ITEM_TYPES = ['Movie', 'Series', 'Season', 'Episode', 'Video', 'MusicVideo', 'BoxSet'];

export const IDENTIFIABLE_TYPES = ['Movie', 'Series', 'Season', 'Episode', 'BoxSet', 'Person', 'MusicAlbum', 'MusicArtist', 'Book', 'Trailer', 'MusicVideo'];

// The per type switches for keeping the summary back. Movies and episodes follow their own switch
// once it's set, and the old single switch until then. Shows, seasons and collections follow only
// their own.
const DESCRIPTION_SWITCHES = {
	Movie: 'hideDetailsMediaDescriptionMovie',
	Series: 'hideDetailsMediaDescriptionShow',
	Season: 'hideDetailsMediaDescriptionSeason',
	Episode: 'hideDetailsMediaDescriptionEpisode',
	BoxSet: 'hideDetailsMediaDescriptionBoxSet'
};

export const hidesMediaDescription = (item, settings) => {
	// A Seerr title isn't in the library yet, so its summary stays to help decide on a request.
	if (isSeerrOnlyItem(item) && !isKidsMode(settings)) return false;
	const own = settings?.[DESCRIPTION_SWITCHES[item?.Type]];
	if (typeof own === 'boolean') return own;
	return settings?.hideDetailsMediaDescription === true && (item?.Type === 'Movie' || item?.Type === 'Episode');
};

// The parent series artwork, for standing in where an episode still or a chapter
// frame would give something away. Null when the series offers no artwork, which
// leaves the caller to fall back to the picture it would have used.
export const seriesThumbUrl = (serverUrl, source, options) => {
	const seriesId = source?.ParentThumbItemId || source?.SeriesId;
	if (!seriesId) return null;
	if (source.ParentThumbImageTag) {
		return getImageUrl(serverUrl, seriesId, 'Thumb', {...options, tag: source.ParentThumbImageTag});
	}
	if (source.SeriesPrimaryImageTag) {
		return getImageUrl(serverUrl, seriesId, 'Primary', {...options, tag: source.SeriesPrimaryImageTag});
	}
	return getImageUrl(serverUrl, seriesId, 'Thumb', options);
};

// A role written in block capitals reads as shouting next to the rest, and one
// person can arrive with several jobs run together in a single field.
const normalizeRoles = (role) => role
	.split(/[;,]/)
	.map((part) => part.trim())
	.filter(Boolean)
	.map((part) => (part.length > 1 && part === part.toUpperCase()
		? part[0] + part.slice(1).toLowerCase()
		: part));

// The people on an item, split the way the detail screens present them: actors
// in Cast, directors and writers merged into Crew. Somebody who both directed
// and acted belongs with the crew, so their name is kept out of the cast.
export const splitCastAndCrew = (people = [], limit = 20, isEpisode = false) => {
	const directors = people.filter((p) => p.Type === 'Director');
	const writers = people.filter((p) => p.Type === 'Writer');
	const crewNames = new Set([...directors, ...writers].map((p) => p.Name));

	const cast = people
		.filter((p) => (p.Type === 'Actor' || p.Type === 'GuestStar') && !crewNames.has(p.Name))
		.slice(0, limit);

	const merged = new Map();
	const directorFallback = isEpisode ? $L('Episode Director') : $L('Director');
	const writerFallback = isEpisode ? $L('Episode Writer') : $L('Writer');

	const addCrew = (person, fallbackRole) => {
		const key = person.Id || person.Name;
		if (!key) return;
		const role = person.Role?.trim() || fallbackRole;
		// An episode's plain Director or Writer reads as Episode Director or Episode Writer.
		const roles = normalizeRoles(isEpisode && role.toLowerCase() === person.Type.toLowerCase() ? fallbackRole : role);
		const existing = merged.get(key);
		if (existing) {
			roles.forEach((r) => existing.roles.add(r));
		} else {
			merged.set(key, {person, roles: new Set(roles)});
		}
	};
	directors.forEach((d) => addCrew(d, directorFallback));
	writers.forEach((w) => addCrew(w, writerFallback));

	const crew = Array.from(merged.values())
		.map(({person, roles}) => ({...person, Role: Array.from(roles).join('\n')}))
		.slice(0, limit);

	return {cast, crew};
};

// A collection has no people of its own, so it takes its titles', in collection order and once per
// name: the directors, the writers, then the actors and guest stars. Spotlight's own people card
// gathers them its own way.
export const boxSetPeople = (titles = []) => {
	const people = titles.flatMap((title) => title.People || []);
	const firstOf = (types) => {
		const seen = new Set();
		return people.filter((person) => person?.Name != null && types.includes(person.Type) && !seen.has(person.Name) && seen.add(person.Name));
	};
	return [...firstOf(['Director']), ...firstOf(['Writer']), ...firstOf(['Actor', 'GuestStar'])];
};

export const getMediaBadges = (item, versionIndex = 0) => {
	const badges = [];
	const mediaSource = item.MediaSources?.[versionIndex] || item.MediaSources?.[0];
	const streams = mediaSource?.MediaStreams || [];
	const video = streams.find(s => s.Type === 'Video');
	const audio = streams.find(s => s.Type === 'Audio');

	if (video) {
		const resolution = videoResolutionLabel({MediaStreams: streams});
		if (resolution) badges.push({type: 'badgeResolution', label: resolution});

		videoRangeBadges(video).forEach((label) => {
			badges.push({type: label.indexOf('DV') === 0 ? 'badgeDv' : 'badgeHdr', label: $L(label)});
		});

		const videoCodec = video.Codec?.toUpperCase();
		if (videoCodec) {
			badges.push({type: 'badgeCodec', label: videoCodec === 'H264' ? 'H.264' : videoCodec});
		}
	}

	const container = mediaSource?.Container?.toUpperCase();
	if (container) {
		badges.push({type: 'badgeContainer', label: container});
	}

	if (audio) {
		if (audio.Profile?.includes('Atmos') || audio.Title?.includes('Atmos')) {
			badges.push({type: 'badgeAtmos', label: $L('ATMOS')});
		} else if (audio.Profile?.includes('DTS:X') || audio.Title?.includes('DTS:X')) {
			badges.push({type: 'badgeDtsx', label: $L('DTS:X')});
		} else if (audio.Channels > 6) {
			badges.push({type: 'badgeSurround', label: `${audio.Channels - 1}.1`});
		} else if (audio.Channels === 6) {
			badges.push({type: 'badgeSurround', label: '5.1'});
		} else if (audio.Channels === 2) {
			badges.push({type: 'badgeSurround', label: $L('Stereo')});
		}

		const audioCodec = audio.Codec?.toUpperCase();
		if (audioCodec) {
			badges.push({type: 'badgeAudioCodec', label: audioCodec === 'TRUEHD' ? 'TrueHD' : audioCodec});
		}
	}

	return badges;
};

// A cast photo, wherever it lives. A Seerr title's people come from TMDB with the url already
// resolved, while the library's own people are fetched from the server by id.
export const castPhotoUrl = (person, serverUrl, maxHeight) => {
	if (person._externalImageUrl) return person._externalImageUrl;
	if (!person.PrimaryImageTag) return null;
	return getImageUrl(serverUrl, person.Id, 'Primary', {maxHeight, quality: 80, tag: person.PrimaryImageTag});
};
