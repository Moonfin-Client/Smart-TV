// The Prismatic Engine behind the page's video element, see ../nativeVideo.js. The shell
// has it in a build that was given the engine. It doesn't answer the page's messages, and
// it reports no tracks, so those come from what the server said about the file.
import {subtitleFontFile} from '@moonfin/app/src/services/subtitleFonts';
import {createHostPlayer} from '../hostPlayer';
import {createNativeVideo} from '../nativeVideo';
import {bootData, onShellMessage, postToShell} from './bridge';

export const isNativePlayerEnabled = () => bootData()?.nativePlayer === true;

// What the page last asked for, sent again with every stream that opens.
const kept = new Map();
const keep = (slot, type, payload) => {
	const before = kept.get(slot);
	if (before && JSON.stringify(before) === JSON.stringify({type, payload})) return;
	kept.set(slot, {type, payload});
	const session = native.session();
	if (session) postToShell(type, {session, ...payload});
};

let next = {live: false, audioTracks: [], audio: -1};
let open = next;

const host = createHostPlayer({
	askShell: async (type, payload) => {
		if (!postToShell(type, payload)) throw new Error('No shell to ask');
	},
	onShellMessage,
	postToShell
});
const native = createNativeVideo({
	...host,
	openStream: (session, {url, hls, startSeconds, autoplay, volume, muted}) => {
		open = next;
		const opening = host.openStream(session, {
			url,
			autoplay,
			volume,
			muted,
			live: open.live && !hls,
			// Told to start at 0, the engine joins a playlist that's still growing at its newest part.
			startSeconds: open.live ? 0 : Math.max(startSeconds, 0.00001),
			audio: open.audio
		});
		kept.forEach(({type, payload}) => postToShell(type, {session, ...payload}));
		return opening;
	},
	onPlayerEvent: (handler) => host.onPlayerEvent((payload) => handler({
		...payload,
		buffered: [[payload.position, payload.buffered]],
		...(payload.event === 'opened' ? {audioTracks: open.audioTracks, selectedAudio: open.audio} : null)
	}))
});

export const getNativeVideoElement = native.getElement;
export const isNativeVideoElement = native.isElement;

// The engine leaves its last picture up, so the page has to go solid again.
export const closeNativeVideo = async (video) => {
	await native.close();
	video.remove();
};

// Whether the next stream is a live one, its audio tracks in the file's order, and the
// place of the one it starts on, -1 to leave that to the engine.
export const describeNextStream = (stream) => {
	next = stream;
};

// Puts a track on as the first or the second one: {ordinal} counts within the file's
// subtitles, {url} is a file of its own, and null is none.
export const showNativeSubtitle = (second, source) => {
	if (source?.url) keep(`track${second}`, 'PLAYER_SUBTITLE_FILE', {second, url: source.url});
	else keep(`track${second}`, 'PLAYER_SELECT_SUBTITLE', {second, index: source ? source.ordinal : -1});
};

// How the picture fills the screen: fit, fill or stretch.
export const zoomNativeVideo = (zoom) => keep('zoom', 'PLAYER_ZOOM', {zoom});

let looks = [];
const sentFonts = new Set();
const faceName = ({font, bold}) => `${font} ${bold ? 'bold' : 'regular'}`;

// Text is in the app's own font until the shell has the picked one.
const sendLooks = () => looks.forEach((look, i) => {
	const {font, ...style} = look;
	keep(`style${i}`, 'PLAYER_SUBTITLE_STYLE', {second: i === 1, ...style, font: sentFonts.has(faceName(look)) ? font : ''});
});

const sendFont = async (look) => {
	const file = await subtitleFontFile(look.font, look.bold);
	const name = faceName(look);
	if (!file || sentFonts.has(name)) return;
	const reader = new window.FileReader();
	reader.onload = () => {
		if (sentFonts.has(name)) return;
		sentFonts.add(name);
		postToShell('PLAYER_FONT', {name, data: reader.result.slice(reader.result.indexOf(',') + 1)});
		sendLooks();
	};
	reader.readAsDataURL(file);
};

// Each pair holds the first track's and the second one's. Both are in one font.
export const layNativeSubtitles = ({styles, delays, clearance, hidden}) => {
	looks = styles;
	sendLooks();
	if (looks[0].font && !sentFonts.has(faceName(looks[0]))) sendFont(looks[0]);
	delays.forEach((seconds, i) => keep(`delay${i}`, 'PLAYER_SUBTITLE_DELAY', {second: i === 1, seconds}));
	keep('covered', 'PLAYER_COVERED', {clearance, hidden});
};
