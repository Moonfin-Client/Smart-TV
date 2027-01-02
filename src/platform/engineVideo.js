// The Prismatic Engine behind the page's media elements, see nativeVideo.js, for a shell that
// has it. The engine reports no tracks, so those come from what the server said about the file.
import {subtitleFontFile} from '@moonfin/app/src/services/subtitleFonts';
import {createHostPlayer} from './hostPlayer';
import {createNativeSound, createNativeVideo} from './nativeVideo';

// A trailer or a preview opens as it is. The player describes its streams.
const PLAIN = {live: false, audioTracks: [], audio: -1};

// The player's picture has the whole screen, since the engine fits it and lays its subtitles out over all of it.
const WHOLE_SCREEN = {x: 0, y: 0, width: 100, height: 100};

// Where the page laid an element out, in percent of the screen.
const boxOnScreen = (element) => {
	const box = element.getBoundingClientRect();
	const share = (at, all) => Math.max(0, Math.min(100, (at / all) * 100));
	const x = share(box.left, window.innerWidth);
	const y = share(box.top, window.innerHeight);
	return {x, y, width: share(box.right, window.innerWidth) - x, height: share(box.bottom, window.innerHeight) - y};
};

const buffered = (payload) => ({...payload, buffered: [[payload.position, payload.buffered]]});

// The shell closes every stream when the app leaves the screen, and doesn't say so.
const leaveWithApp = (media) => {
	document.addEventListener('visibilitychange', () => document.hidden && media.leaveNative());
	window.addEventListener('pagehide', () => media.leaveNative());
	return media;
};

const faceName = ({font, bold}) => `${font} ${bold ? 'bold' : 'regular'}`;

// shell has the platform's askShell, onShellMessage and postToShell.
export const createEngineVideo = (shell) => {
	const {postToShell} = shell;

	// What the page last asked for, sent again with every stream the player opens.
	const kept = new Map();
	const keep = (slot, type, payload) => {
		const before = kept.get(slot);
		if (before && JSON.stringify(before) === JSON.stringify({type, payload})) return;
		kept.set(slot, {type, payload});
		const session = native.session();
		if (session) postToShell(type, {session, ...payload});
	};

	let next = PLAIN;
	let open = PLAIN;

	const host = createHostPlayer(shell);
	const openStream = (session, {url, hls, startSeconds, autoplay, volume, muted}, {audioTracks, audio, live, ...stream}, sound) => host.openStream(session, {
		...stream,
		url,
		autoplay,
		volume,
		muted,
		sound,
		live: live && !hls,
		// Told to start at 0, the engine joins a playlist that's still growing at its newest part.
		startSeconds: live ? 0 : Math.max(startSeconds, 0.00001)
	});

	let element = null;
	let place = '';
	// True when that's a new place.
	const layPicture = (session) => {
		const rect = open === PLAIN ? boxOnScreen(element) : WHOLE_SCREEN;
		const at = JSON.stringify(rect);
		if (at === place) return false;
		place = at;
		host.setRect(session, rect);
		return true;
	};
	// A box is filled to its edges, and the whole screen shows the whole picture.
	const zoomPlain = (session) => postToShell('PLAYER_ZOOM', {session, zoom: element.style.width === '100%' ? 'fit' : 'fill'});

	const native = createNativeVideo({
		...host,
		openStream: (session, options) => {
			open = next;
			next = PLAIN;
			// It came off the page with the last stream, so one that plays on after the app was away puts it back.
			if (!element.isConnected) document.body.insertBefore(native.getElement(), document.body.firstChild);
			layPicture(session);
			const opening = openStream(session, options, open, false);
			if (open.audio >= 0) host.selectAudio(session, open.audio);
			if (open === PLAIN) zoomPlain(session);
			else kept.forEach(({type, payload}) => postToShell(type, {session, ...payload}));
			return opening;
		},
		closeStream: (session) => {
			// The engine leaves its last picture up, so the page goes solid again unless another stream follows right away.
			setTimeout(() => native.session() || element.remove(), 0);
			return host.closeStream(session);
		},
		onPlayerEvent: (handler) => host.onPlayerEvent((payload) => {
			const unasked = payload.event === 'paused' && !native.getElement().paused;
			handler({
				...buffered(payload),
				...(payload.event === 'opened' ? {audioTracks: open.audioTracks, selectedAudio: open.audio} : null)
			});
			const session = native.session();
			if (!session || payload.session !== session) return;
			if (unasked) element.dispatchEvent(new Event('pausedbyitself'));
			// The page may have laid it out anew on hearing that.
			if (layPicture(session) && open === PLAIN) zoomPlain(session);
		})
	});

	const getNativeVideoElement = () => {
		const video = native.getElement();
		if (!element) element = leaveWithApp(video);
		return video;
	};

	// For sound alone, beside whatever else plays.
	const createNativeSoundElement = () => leaveWithApp(createNativeSound({
		...host,
		openStream: (session, options) => openStream(session, options, PLAIN, true),
		onPlayerEvent: (handler) => host.onPlayerEvent((payload) => handler(buffered(payload)))
	}));

	// The player's next stream, as it's about to open it. Anything in more goes to the shell with it.
	const describeNextStream = ({mediaSource, playMethod, isLive, audio}, more) => {
		// Only the file itself has every track, and in it the server counts them in the file's order
		const streams = playMethod === 'DirectPlay' ? (mediaSource?.MediaStreams || []).filter((stream) => stream.Type === 'Audio' && !stream.IsExternal) : [];
		next = {
			...more,
			live: !!isLive,
			audioTracks: streams.map((stream) => ({language: stream.Language, label: stream.DisplayTitle})),
			// -1 leaves it to the engine
			audio: audio ? streams.findIndex((stream) => stream.Index === audio.streamIndex) : -1
		};
	};

	// Puts a track on as the first or the second one: {ordinal} counts within the file's
	// subtitles, {url} is a file of its own, and null is none.
	const showNativeSubtitle = (second, source) => {
		if (source?.url) keep(`track${second}`, 'PLAYER_SUBTITLE_FILE', {second, url: source.url});
		else keep(`track${second}`, 'PLAYER_SELECT_SUBTITLE', {second, index: source ? source.ordinal : -1});
	};

	// How the picture fills the screen: fit, fill or stretch.
	const zoomNativeVideo = (zoom) => keep('zoom', 'PLAYER_ZOOM', {zoom});

	let looks = [];
	const sentFonts = new Set();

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
	const layNativeSubtitles = ({styles, delays, clearance, hidden}) => {
		looks = styles;
		sendLooks();
		if (looks[0].font && !sentFonts.has(faceName(looks[0]))) sendFont(looks[0]);
		delays.forEach((seconds, i) => keep(`delay${i}`, 'PLAYER_SUBTITLE_DELAY', {second: i === 1, seconds}));
		keep('covered', 'PLAYER_COVERED', {clearance, hidden});
	};

	return {
		getNativeVideoElement,
		isNativeVideoElement: native.isElement,
		closeNativeVideo: native.close,
		createNativeSoundElement,
		describeNextStream,
		showNativeSubtitle,
		zoomNativeVideo,
		layNativeSubtitles
	};
};
