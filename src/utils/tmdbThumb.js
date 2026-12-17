// The titled TMDB thumb the Moonfin plugin picks for a movie or show from Seerr or an
// outside list, the wide picture a card grows into when the server has no art of its own.

import {getApiKey, getServerUrl, getTokenParam} from '../services/jellyfinApi';
import {isLegacyTizen, isWebOS} from '../platform';
import {knownPlexMoonbase, knownSiloMoonbase, moonbaseAssetUrl} from '../services/moonbaseEndpoint';

// Whether the plugin can hand thumbs out. App keeps it in step with the plugin ping, so a
// card can ask without reading the Seerr context.
let thumbsAvailable = false;

export const setTmdbThumbsAvailable = (available) => {
	thumbsAvailable = available === true;
};

// A movie or show from Seerr or an outside list that the server doesn't hold. Tiles carry
// the same Seerr marks but stand for a genre, studio or network, and an owned title has
// the library's own art.
export const isUnownedSeerrTitle = (item) => Boolean(item?._seerr) &&
	!item._resolvedFromExternal &&
	(!item._seerrType || item._seerrType === 'item') &&
	(item._seerrMediaType === 'movie' || item._seerrMediaType === 'tv');

// The type and the TMDB or IMDb id of an outside movie or show: a Seerr card, an outside list's
// title or a Radarr or Sonarr calendar title. Null for tiles, shortcuts and owned titles.
export const outsideTitleIds = (item) => {
	if (!isUnownedSeerrTitle(item)) return null;
	const tmdbId = item._seerrRaw?.mediaId ?? item.ProviderIds?.Tmdb;
	const imdbId = item._seerrRaw?.imdbId ?? item.ProviderIds?.Imdb;
	return tmdbId || imdbId ? {type: item._seerrMediaType, tmdbId, imdbId} : null;
};

// Image tags can't send auth headers, so the token rides in the query. An IMDb id only
// counts when there's no TMDB id.
export const seerrThumbUrl = (item) => {
	const ids = thumbsAvailable ? outsideTitleIds(item) : null;
	if (!ids) return null;
	const id = ids.tmdbId ? `tmdbId=${encodeURIComponent(ids.tmdbId)}` : `imdbId=${encodeURIComponent(ids.imdbId)}`;

	const server = (getServerUrl() || '').replace(/\/+$/, '');
	const token = getApiKey();
	if (!server || !token) return null;
	// The sets that load TMDB images over http, since https to TMDB can fail there, ask the
	// plugin to send them to TMDB over http too.
	const scheme = isWebOS() || isLegacyTizen() ? '&scheme=http' : '';
	const path = `/Moonfin/Tmdb/Thumb?type=${item._seerrMediaType}&${id}${scheme}`;
	if (knownSiloMoonbase(server) || knownPlexMoonbase(server)) return moonbaseAssetUrl(server, path, token);
	return `${server}${path}&${getTokenParam()}=${encodeURIComponent(token)}`;
};

// The wide picture such a title shows, the plugin thumb first and the plain backdrop when
// the plugin can't make one. failedUrl is a thumb that already failed to load, so a title
// the plugin has nothing for falls back instead of staying broken.
export const seerrWideArtUrl = (item, failedUrl = null) => {
	if (!isUnownedSeerrTitle(item)) return null;
	const thumb = seerrThumbUrl(item);
	if (thumb && thumb !== failedUrl) return thumb;
	return item._externalBackdropUrl || null;
};
