// Silo's shuffles, which play every movie and episode of a scope once before any repeats. Starting one isn't
// retry-safe, since a repeat starts a second shuffle, but advancing is.

import {parseSiloCollectionId, siloTypeOfId} from './siloMapper';
import {isVega} from '../platform';

const CAPABILITIES_MS = 10 * 60 * 1000;
// Fire TV gets its pictures through the shell as data URLs, so it asks for them near the size they're drawn at.
const LIST_IMAGES = isVega() ? {image_size: 'medium', poster_width: 300, backdrop_width: 1280} : {image_size: 'medium'};

/** Silo's scope for an item in Jellyfin's shape, or null for one Silo can't shuffle. */
const siloShuffleScope =(item) => {
	const id = item?.Id == null ? '' : String(item.Id);
	if (!id) return null;
	const collection = parseSiloCollectionId(id);
	if (collection) return {kind: collection.libraryId == null ? 'user_collection' : 'library_collection', id: collection.id};
	const type = siloTypeOfId(id);
	if (type === 'series' || type === 'season') return {kind: type, id};
	// A library's view. Person ids are numbers too.
	if (/^\d+$/.test(id) && ['CollectionFolder', 'UserView', 'Folder'].includes(item.Type)) return {kind: 'library', id};
	return null;
};

/** `map(card)` turns a Silo card into the app's item. */
export const createSiloShuffles = ({call, map}) => {
	let kinds = null;
	const scopeKinds = () => {
		if (!kinds || Date.now() - kinds.at > CAPABILITIES_MS) {
			const promise = call('/api/v2/shuffles/capabilities')
				.then((caps) => (caps?.state === 'available' && caps.allowed !== false ? (caps.scope_kinds || []).filter((k) => typeof k === 'string') : []))
				// A failed read counts as none and is asked again next time.
				.catch(() => {
					kinds = null;
					return [];
				});
			kinds = {at: Date.now(), promise};
		}
		return kinds.promise;
	};

	const shuffleOf = (answer) => {
		const current = answer?.current ? map(answer.current) : null;
		if (answer?.id == null || !current) throw new Error('Expected a shuffle from Silo');
		const next = answer.next ? map(answer.next) : null;
		// Next equals current only when the scope has one item.
		return {id: String(answer.id), current, next: next && next.Id !== current.Id ? next : null};
	};

	return {
		canShuffle: async (item) => {
			const scope = siloShuffleScope(item);
			return Boolean(scope) && (await scopeKinds()).includes(scope.kind);
		},
		startShuffle: async (item) => {
			const scope = siloShuffleScope(item);
			if (!scope) throw new Error(`Silo can't shuffle ${item?.Id}`);
			return shuffleOf(await call('/api/v2/shuffles', {method: 'POST', query: LIST_IMAGES, body: {scope}}));
		},
		// Null when the shuffle is gone.
		advanceShuffle: async (shuffleId, fromItemId) => {
			try {
				return shuffleOf(await call(`/api/v2/shuffles/${encodeURIComponent(shuffleId)}/advance`,
					{method: 'POST', query: LIST_IMAGES, body: {from_content_id: fromItemId}}));
			} catch (err) {
				if (err?.status === 404) return null;
				throw err;
			}
		}
	};
};
