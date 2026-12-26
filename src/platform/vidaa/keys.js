// The VIDAA browser's store key map (tvstore_keys.user.js). Backspace also acts as Back.
export const VIDAA_KEYS = {
	BACK: 461,
	EXIT: 502,
	PLAY: 415,
	PAUSE: 19,
	STOP: 413,
	REWIND: 412,
	FAST_FORWARD: 417,
	PLAY_PAUSE: 463,
	RED: 403,
	GREEN: 404,
	YELLOW: 405,
	BLUE: 406,
	CHANNEL_UP: 427,
	CHANNEL_DOWN: 428,
	GUIDE: 458,
};

// Some firmware sends only the key name, or a Chromium code instead of the OIPF one.
const NAMES = {
	ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, OK: 13, Enter: 13,
	Back: VIDAA_KEYS.BACK, BrowserBack: VIDAA_KEYS.BACK, GoBack: VIDAA_KEYS.BACK, Escape: 27,
	Exit: VIDAA_KEYS.EXIT, Guide: VIDAA_KEYS.GUIDE,
	MediaPlay: VIDAA_KEYS.PLAY, MediaPause: VIDAA_KEYS.PAUSE, Pause: VIDAA_KEYS.PAUSE,
	MediaPlayPause: VIDAA_KEYS.PLAY_PAUSE, MediaStop: VIDAA_KEYS.STOP,
	MediaRewind: VIDAA_KEYS.REWIND, MediaFastForward: VIDAA_KEYS.FAST_FORWARD,
	MediaTrackPrevious: 424, MediaPreviousTrack: 424, MediaTrackNext: 425, MediaNextTrack: 425,
	ChannelUp: VIDAA_KEYS.CHANNEL_UP, ChannelDown: VIDAA_KEYS.CHANNEL_DOWN
};
const ALIASES = {
	166: VIDAA_KEYS.BACK, 10009: VIDAA_KEYS.BACK, 176: 425, 177: 424,
	178: VIDAA_KEYS.STOP, 179: VIDAA_KEYS.PLAY_PAUSE, 10252: VIDAA_KEYS.PLAY_PAUSE
};

// Keep one press and release for the focus manager and the handlers that read keyCode directly.
const normalize = (event) => {
	if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
	const code = event.keyCode || event.which;
	if (code === 229) return;
	const mapped = code ? ALIASES[code] || code : NAMES[event.key] || NAMES[event.code];
	if (typeof mapped !== 'number' || mapped === event.keyCode) return;
	try {
		Object.defineProperties(event, {keyCode: {value: mapped}, which: {value: mapped}});
	} catch (e) {
		// Engines with immutable keyboard events keep the original code.
	}
};

export const installVidaaKeys = () => {
	if (typeof window === 'undefined') return;
	window.addEventListener('keydown', normalize, true);
	window.addEventListener('keyup', normalize, true);
};
