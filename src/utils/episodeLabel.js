// Episode numbers as the screens print them. A multi-episode file (IndexNumberEnd past its
// IndexNumber) shows its whole range: 3-4, S1:E3-4.
export const episodeNumberText = (it) => {
	const start = it?.IndexNumber;
	if (start == null) return '';
	const end = it.IndexNumberEnd;
	return typeof end === 'number' && end > start ? `${start}-${end}` : String(start);
};

export const seasonEpisodeCode = (it, separator = ':') =>
	it?.ParentIndexNumber != null && it?.IndexNumber != null
		? `S${it.ParentIndexNumber}${separator}E${episodeNumberText(it)}`
		: '';
