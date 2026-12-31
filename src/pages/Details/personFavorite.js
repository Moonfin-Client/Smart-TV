import {isPlexServer} from '../../utils/plexUrls';
import {isSiloServer} from '../../utils/siloUrls';

// Plex and Silo keep no favorites for people, and Silo keeps none for seasons or collections either.
export const offersFavorite = (type, serverUrl) =>
	type === 'Person' ? !isPlexServer(serverUrl) && !isSiloServer(serverUrl) : !((type === 'Season' || type === 'BoxSet') && isSiloServer(serverUrl));

// Silo rates films and shows only.
export const offersRating = (type, serverUrl) => !(['Season', 'Episode', 'BoxSet'].indexOf(type) >= 0 && isSiloServer(serverUrl));
