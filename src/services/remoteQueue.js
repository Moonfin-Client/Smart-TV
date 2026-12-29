// The music queue another client asked for, built from what getItems found. getItems doesn't keep
// the order asked for, so the queue follows the sender's ids, and a repeated id gets its own copy so
// picking the second one in Up Next lands on that row. Only music is kept, and null comes back when
// the item to start on isn't music, so a video sent here is ignored.
const isAudio = (item) => item.MediaType === 'Audio'

export const remoteQueue = (ids, items, startIndex) => {
	const byId = new Map(items.map((item) => [String(item.Id), item]))
	const ordered = ids.map((id) => {
		const item = byId.get(id)
		return item ? {...item} : null
	}).filter(Boolean)
	const first = ordered[Math.min(Math.max(0, startIndex || 0), ordered.length - 1)]
	if (!first || !isAudio(first)) return null
	const tracks = ordered.filter(isAudio)
	return {tracks, index: tracks.indexOf(first)}
}
