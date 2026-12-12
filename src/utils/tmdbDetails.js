import {getImageUrl} from '../services/seerrApi';

// What the plugin's TMDB details (/Moonfin/Tmdb/Details) give an outside movie or show: its
// overview, rating, genres, runtime and logo, each left out when TMDB has none. The logo is always
// set, to null when there isn't one.
export const tmdbDetailFields = (details) => {
	const out = {LogoUrl: details?.logoPath ? getImageUrl(details.logoPath, 'w500') : null};
	if (details?.overview) out.Overview = details.overview;
	if (details?.rating != null) out.CommunityRating = details.rating;
	if (details?.genres?.length) out.Genres = details.genres;
	if (details?.runTimeTicks != null) out.RunTimeTicks = details.runTimeTicks;
	return out;
};

// An outside card with TMDB's logo, genres and runtime. The card keeps its own title, year, rating
// and overview, with TMDB's overview only when it has none.
export const withTmdbDetails = (item, details) => {
	const {Overview, CommunityRating, ...extra} = tmdbDetailFields(details);
	return {...item, ...extra, Overview: item.Overview || Overview};
};
