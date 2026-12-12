import {personDateLines} from '../../../utils/personCredits';
import {detailMetaLine} from '../../../utils/detailMetaLine.js';

// Status, the upcoming episode and Seerr have the hero's badge row, so only the year, the rating
// and the runtime and seasons share the line, in the Metadata Row's order and switches.
const ON_THE_LINE = ['year', 'parentalRating', 'seasons', 'episodes', 'episode', 'runtime', 'endsAt'];

// The facts line under the hero's title. Genres, the series status and the ratings have rows of
// their own, so they're left out.
export const nouveauMetaPieces = ({item, year, officialRating, runtime, endsAt, seasonCount, episodeCount, showsBirthplace = true, order, hidden}) => {
	// A person has no year, rating or runtime, so their line is when they lived and where they
	// were born.
	if (item.Type === 'Person') {
		const pieces = personDateLines(item.PremiereDate, item.EndDate);
		if (showsBirthplace && item.ProductionLocations?.[0]) pieces.push(item.ProductionLocations[0]);
		return pieces;
	}
	return detailMetaLine({item, order, hidden, year, officialRating, runtime, endsAt, seasonCount, episodeCount})
		.filter((piece) => ON_THE_LINE.includes(piece.id))
		.map((piece) => piece.text);
};
