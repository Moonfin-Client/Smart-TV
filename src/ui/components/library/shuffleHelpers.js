import {getTokenParam} from '../../../services/jellyfinApi.js';
import {getBackdropId, getBackdropTag, getImageUrl} from '../../../utils/helpers.js';
import {isPlexServer, plexImageUrl} from '../../../utils/plexUrls.js';
import {isSiloServer, siloImageUrl} from '../../../utils/siloUrls.js';

const TICKS_PER_MINUTE = 600000000;

// Items can come from any server in unified mode, so the URL uses the item's own server details
// when it carries them.
export const buildItemImageUrl = (item, fallbackServerUrl, fallbackAccessToken) => {
	const serverUrl = item?._serverUrl || fallbackServerUrl;
	const accessToken = item?._serverAccessToken || fallbackAccessToken;
	if (!serverUrl || !item?.Id) return '';

	const tag = item.ImageTags?.Primary || item.SeriesPrimaryImageTag || item.ParentThumbImageTag || '';
	if (isPlexServer(serverUrl)) return plexImageUrl(serverUrl, item.Id, 'Primary', {fillWidth: 320, fillHeight: 480, tag}) || '';
	if (isSiloServer(serverUrl)) return siloImageUrl(serverUrl, item.Id, 'Primary', {tag}) || '';
	const tagParam = tag ? `&tag=${encodeURIComponent(tag)}` : '';
	const tokenParam = accessToken ? `&${getTokenParam(item._serverType)}=${encodeURIComponent(accessToken)}` : '';

	return `${serverUrl}/Items/${item.Id}/Images/Primary?fillWidth=320&fillHeight=480&quality=80${tagParam}${tokenParam}`;
};

export const buildBackdropUrl = (item, fallbackServerUrl, maxWidth) => {
	const id = getBackdropId(item);
	if (!id) return '';
	return getImageUrl(item._serverUrl || fallbackServerUrl, id, 'Backdrop', {maxWidth, quality: 80, tag: getBackdropTag(item)}) || '';
};

export const buildLibraryImageUrl = (library, fallbackServerUrl) => {
	const tag = library?.ImageTags?.Primary;
	if (!tag) return '';
	return getImageUrl(library._serverUrl || fallbackServerUrl, library.Id, 'Primary', {maxWidth: 540, quality: 80, tag}) || '';
};

const formatRuntime = (ticks) => {
	const totalMinutes = Math.floor(Number(ticks || 0) / TICKS_PER_MINUTE);
	if (!totalMinutes) return '';
	const hours = Math.floor(totalMinutes / 60);
	const minutes = totalMinutes % 60;
	return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
};

// The rating isn't here since the pick draws it in a box of its own.
export const getInfoBits = (item) => [
	item?.Genres?.length ? item.Genres.slice(0, 3).join(', ') : '',
	item?.Type === 'Movie' ? formatRuntime(item.RunTimeTicks) : '',
	item?.ProductionYear ? String(item.ProductionYear) : '',
	item?.CommunityRating ? `★ ${Number(item.CommunityRating).toFixed(1)}` : ''
].filter(Boolean);
