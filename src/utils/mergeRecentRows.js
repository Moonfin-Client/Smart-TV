// One home row per library type instead of one per library. A title held in two
// libraries, or on two servers, is kept once, and the newest date wins the
// ordering across them.

import $L from '../services/i18n.js';

import {foldCopies} from './mergedCopies';
import {parseServerDate} from './serverDate';

const MERGED_ROW_LIMIT = 16;

export const genericCollectionLabel = (collectionType) => {
	switch (collectionType) {
		case 'movies': return $L('Movies');
		case 'tvshows':
		case 'shows': return $L('TV Shows');
		case 'music': return $L('Music');
		case 'livetv': return $L('Live TV');
		case 'books': return $L('Books');
		case 'audiobooks': return $L('Audiobooks');
		case 'musicvideos': return $L('Music Videos');
		case 'homevideos':
		case 'photos': return $L('Home Videos');
		default:
			return collectionType
				? collectionType.charAt(0).toUpperCase() + collectionType.slice(1)
				: $L('Media');
	}
};

// A show's own DateCreated is when it first arrived and a new season only moves its
// DateLastMediaAdded, so the newer of the two is when something was last added.
export const latestAddedDate = (item) => {
	const created = parseServerDate(item?.DateCreated);
	const added = parseServerDate(item?.DateLastMediaAdded);
	if (!created || !added) return created || added;
	return added > created ? added : created;
};

// Takes [{lib, items}] and folds them into one group per collection type, newest first by dateOf
// with undated items last. A season card only carries the date its show first arrived, so a card
// counts as no older than the cards after it in its own row, which keeps each row in its server's
// order. With foldCopies, as merged libraries show it, two servers' copies of a title are one card
// that carries the other copies, the newest one leading.
export const mergeRecentRows = (entries, dateOf, {foldCopies: fold = false} = {}) => {
	const byType = new Map();
	for (let i = 0; i < entries.length; i++) {
		const collectionType = (entries[i].lib?.CollectionType || '').toLowerCase();
		let group = byType.get(collectionType);
		if (!group) {
			group = [];
			byType.set(collectionType, group);
		}
		const items = entries[i].items || [];
		const start = group.length;
		let newest = null;
		for (let j = items.length - 1; j >= 0; j--) {
			const date = items[j] ? dateOf(items[j]) : null;
			if (date && (!newest || date > newest)) newest = date;
			group[start + j] = {item: items[j], time: newest ? newest.getTime() : null, at: start + j};
		}
	}

	const rows = [];
	byType.forEach((group, collectionType) => {
		// Ties keep their place, since Chrome 38's sort isn't stable.
		group.sort((a, b) => {
			if (a.time === b.time) return a.at - b.at;
			if (a.time === null) return 1;
			if (b.time === null) return -1;
			return b.time - a.time;
		});
		const seen = {};
		const kept = [];
		for (let i = 0; i < group.length; i++) {
			const item = group[i].item;
			// Two servers can use the same id, so a folding row knows an item by its server too.
			const key = fold ? `${item?._serverId || ''}|${item?.Id}` : item?.Id;
			if (!item?.Id || seen[key]) continue;
			seen[key] = true;
			kept.push(item);
		}
		if (!kept.length) return;
		const items = fold ? foldCopies(kept) : kept;
		rows.push({
			collectionType,
			cardType: collectionType === 'music' ? 'square' : 'portrait',
			items: items.slice(0, MERGED_ROW_LIMIT)
		});
	});
	return rows;
};
