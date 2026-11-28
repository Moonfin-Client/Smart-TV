// Starts music another client sends here, a phone's "Play on..." or a command from the server, and
// lets it drive the music player.
import { api } from './jellyfinApi.js'
import { router } from '../app/router.js'
import * as player from '../state/audioPlayer.js'
import { setPlayerControls } from './remoteControl.js'
import { remoteQueue } from './remoteQueue.js'

const TICKS = 10000000
const itemsOf = (res) => (Array.isArray(res) ? res : (res && res.Items) || [])

const active = () => !!player.audio && player.audio.active

export const playItems = async (itemIds, options = {}) => {
	const ids = (itemIds || []).filter(Boolean).map(String)
	if (!ids.length) return
	const res = await api
		.getItems({Ids: ids.join(','), Fields: 'MediaSources,MediaStreams'})
		.catch(() => null)
	// The sender may have moved on while the lookup ran.
	if (options.isCurrent && !options.isCurrent()) return
	const queue = remoteQueue(ids, itemsOf(res), options.startIndex)
	if (!queue) return
	player.play(queue.tracks, queue.index, (options.startPositionTicks || 0) / TICKS)
	router.to('/nowplaying')
}

// The transport commands remoteControl.js forwards. A video player pushes its own controls on top
// while it plays and hands back to these when it closes.
const controls = {
	pause: () => {
		if (active() && player.audio.playing) player.toggle()
	},
	resume: () => {
		if (active() && !player.audio.playing) player.toggle()
	},
	playPause: () => {
		if (active()) player.toggle()
	},
	stop: () => {
		if (active()) player.stop()
	},
	seek: (ticks) => {
		const seconds = (Number(ticks) || 0) / TICKS
		if (active()) player.seek(Math.max(0, seconds))
	},
	next: () => {
		if (active()) player.next()
	},
	previous: () => {
		if (active()) player.previous()
	},
	rewind: () => {
		if (active()) player.seek(Math.max(0, player.currentTime() - 10))
	},
	fastForward: () => {
		if (active()) player.seek(player.currentTime() + 10)
	},
	setRepeatMode: (mode) => player.setRepeat(mode),
	setShuffle: (on) => player.setShuffle(on),
}

export const installRemotePlayback = () => setPlayerControls({current: controls})
