// The widths a modern home row card is laid out from.

import { seasonEpisodeCode } from '../../../utils/episodeLabel.js';

// Grandparents stops at the Extra Large height here, since a modern row any
// taller no longer fits on the screen.
const POSTER_SIZE_MULTIPLIERS = {small: 0.8, default: 1, large: 1.2, xlarge: 1.4, grandparents: 1.4};

// Only the My Media row answers to the setting. Live TV draws its Guide and
// Recordings tiles as collection folders too, and going by the item would
// restyle a row the setting says nothing about.
export const isStaticLibraryCard = (isLibraryRow, settings) =>
	isLibraryRow === true && settings?.modernCardsOnMyMediaRow !== true;

export const posterSizeScale = (posterSize) => POSTER_SIZE_MULTIPLIERS[posterSize] || 1;

const BASE_IMAGE_HEIGHT = 360;

// Worked out together because a tile held static sits at the width a card grows
// to on focus, which is what lines the row up with the ones around it.
export const modernCardMetrics = ({posterSize, isSquareItem, isStatic}) => {
	const height = BASE_IMAGE_HEIGHT * posterSizeScale(posterSize);
	const imageHeight = Math.round(height);
	const expandedWidth = Math.round(height * 16 / 9);
	const posterWidth = isSquareItem ? imageHeight : Math.round((height * 2) / 3);

	return {imageHeight, expandedWidth, cardWidth: isStatic ? expandedWidth : posterWidth};
};

// Room under a modern card's art for three lines of caption, its title and two lines below.
export const MODERN_CAPTION_ROOM = 89;

// The space below each modern row. The other clients size the padding slider in their own
// units, so the stored value lands here as a margin. Up to 420 it moves in smaller steps, so
// every stop changes the spacing, and even the lowest stop never reaches into the caption room
// of the row above. Full screen rows pace themselves.
const modernRowSpacing = (settings) => {
	if (settings?.fullScreenRows) return null;
	const offset = Math.min(Math.max((settings?.modernHomeRowsPadding ?? 360) - 400, -40), 200);
	return offset < 20 ? Math.round((offset + 40) * 34 / 60) : Math.max(34, offset);
};

// The space below each home row. The other clients size the padding sliders in their own units,
// so the stored value is turned into it here. Classic rows count from the slider's lowest step,
// so they sit a little closer at every setting. Full screen rows pace themselves.
export const homeRowSpacing = (settings) => {
	if (settings.fullScreenRows) return null;
	return settings.homeRowsStyle !== 'v1'
		? modernRowSpacing(settings)
		: Math.max(0, (settings.classicHomeRowsPadding ?? 30) - 10);
};

// A Carousel row is a Modern row with the focused title's panel under its cards. Music rows, My
// Media and the Live TV tiles keep plain Modern cards, and Studios stays Classic in every style.
export const isCarouselRow = (row, settings) => settings.homeRowsStyle === 'carousel' &&
	row.id !== 'studios' && row.type !== 'square' && !row.isLibraryRow && !row.isLiveTvRow;

// The fade in the panel's own color, the same array per color since the baked image is cached by it.
const panelScrims = new Map();
export const carouselPanelScrim = (rgb = '16, 18, 24') => {
	if (!panelScrims.has(rgb)) {
		panelScrims.set(rgb, [
			{to: 'top', rgb, stops: [[0, 0.7], [0.35, 0]]},
			{to: 'right', rgb, stops: [[0, 1], [0.34, 1], [0.46, 0.9], [0.6, 0.5], [0.78, 0]]}
		]);
	}
	return panelScrims.get(rgb);
};

export const getEpisodeLabels = (item) => {
	if (!item) return null;
	if (item.Type === 'Episode') {
		if (!Number.isFinite(item.ParentIndexNumber) || !Number.isFinite(item.IndexNumber)) return null;
		const short = seasonEpisodeCode(item);
		return {
			short,
			full: item.SeriesName ? `${short} - ${item.Name}` : short
		};
	}
	if (item.Type === 'Season' && item.SeriesName) {
		return {
			short: item.Name,
			full: item.Name
		};
	}
	return null;
};

export const getCardDisplayTitle = (item) => {
	if (!item) return '';
	if (item.Type === 'Episode' || item.Type === 'Season') {
		return item.SeriesName || item.Name;
	}
	return item.Name;
};
