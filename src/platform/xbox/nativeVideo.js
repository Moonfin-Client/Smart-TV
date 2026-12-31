// The host's two players behind the page's media elements, see ../nativeVideo.js, and the
// settings that go with them: the console's own one, and the Prismatic Engine in a build
// that has it.
import {createEngineVideo} from '../engineVideo';
import {createHostPlayer} from '../hostPlayer';
import {createNativeVideo} from '../nativeVideo';
import {askShell, engineAvailable, nativePlayerAvailable, onShellMessage, postToShell} from './bridge';

const SETTINGS_KEY = 'moonfin_settings';

const savedSettings = () => {
	try {
		return JSON.parse(window.localStorage.getItem(SETTINGS_KEY) || '{}') || {};
	} catch (e) {
		return {};
	}
};

// The console player plays unless the host doesn't have one or the viewer turned it off.
export const isNativePlayerEnabled = () => nativePlayerAvailable() && savedSettings().xboxNativePlayer !== false;

// The engine plays once the viewer turned it on.
export const isEngineEnabled = () => engineAvailable() && savedSettings().xboxPrismaticEngine === true;

export const isPassthroughEnabled = () => (isEngineEnabled() || isNativePlayerEnabled()) && savedSettings().xboxPassthrough === true;

export const isDolbyVisionEnabled = () => isNativePlayerEnabled() && savedSettings().xboxDolbyVision !== false;

let reader = {};

const shell = {askShell, onShellMessage, postToShell};
export const engine = createEngineVideo({
	...shell,
	askShell: (type, payload, wait) => askShell(type, type === 'PLAYER_OPEN' ? {...payload, engine: true} : payload, wait)
});

const host = createHostPlayer(shell);
const native = createNativeVideo({
	...host,
	openStream: (session, options) => {
		// The choice holds for this one open, so a stream nobody chose for leaves it to FFmpeg
		const chosen = reader;
		reader = {};
		return host.openStream(session, {...options, ...chosen});
	}
});

export const getNativeVideoElement = native.getElement;
export const isNativeVideoElement = native.isElement;
export const closeNativeVideo = native.close;

// Puts the console's player where the page laid the element out. False when nothing is open.
export const placeNativeVideo = () => {
	const session = native.session();
	if (!session) return false;
	host.setRect(session, native.box());
	return true;
};

let display = null;
host.onPlayerEvent((payload) => {
	if (payload?.event === 'display') display = payload;
});
export const forgetNativeDisplay = () => {
	display = null;
};
// What the host last put the display in for the open film, {ok, mode, reason, hdr}, or null
export const getNativeDisplay = () => display;

// How the next stream opens: with the system's reader, told whether it's HDR10 since only
// FFmpeg would have read that out of the file, in which Dolby Vision profile (5, 7 or 8, or
// null for none), and whether its sound goes to the console as it is in the file.
export const chooseNativeReader = ({system, hdr10, dolbyVision, passthrough}) => {
	reader = {
		...(system ? {reader: 'system', fallback: true, hdr10} : null),
		...(dolbyVision ? {dolbyVision} : null),
		...(passthrough ? {passthrough: true} : null)
	};
};

// Where the player is, with the decoders it opened the stream with
export const getNativeState = () => askShell('PLAYER_GET_STATE');
