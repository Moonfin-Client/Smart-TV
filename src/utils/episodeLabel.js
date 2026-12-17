import $L from '../services/i18n.js';

// Episode numbers as the screens print them. A multi-episode file (IndexNumberEnd past its
// IndexNumber) shows its whole range: 3-4, S1:E3-4.
export const episodeNumberText = (it) => {
	const start = it?.IndexNumber;
	if (start == null) return '';
	const end = it.IndexNumberEnd;
	return typeof end === 'number' && end > start ? `${start}-${end}` : String(start);
};

// "S1:E3" in the app's language, or nothing without both numbers.
export const episodeCode = (season, episode) =>
	season != null && episode != null && episode !== ''
		? $L('S{season}:E{episode}').replace('{season}', season).replace('{episode}', episode)
		: '';

export const seasonEpisodeCode = (it) => episodeCode(it?.ParentIndexNumber, episodeNumberText(it));
