// Messages between the web app and this shell.
//
// The page talks to the shell with window.ReactNativeWebView.postMessage, which
// takes one string. The shell talks to the page by injecting a script that
// dispatches a moonfin:vega CustomEvent on window. Both directions carry the same
// envelope, and the version lets either side refuse what it doesn't understand.

export const BRIDGE_VERSION = 1;
export const PAGE_EVENT = 'moonfin:vega';

// Page to shell
export type PageMessage =
	| {type: 'EXIT_APP'}
	// Whether the engine plays from the next start on.
	| {type: 'PLAYER_CHOICE'; payload: {on: boolean}}
	| {type: 'LOG'; payload: unknown}
	| {type: 'ALLOW_INSECURE_HOST'; payload: {host: string}}
	| {type: 'PLAYBACK_SESSION'; payload: PlaybackSession | null}
	| {type: 'PLAYBACK_STOP'; payload: PlaybackSession}
	| {type: 'READ_MANIFEST'; payload: ManifestRequest}
	| {type: 'HTTP_REQUEST'; payload: HttpRequest}
	// Where the picture goes, in percent of the screen.
	| {type: 'PLAYER_SET_RECT'; payload: {session: number; x: number; y: number; width: number; height: number}}
	| PlayerMessage;

// What the page asks of the engine's player. The session is the number the page gave the stream, second is the
// second subtitle track, times are in seconds, and tracks count from 0 within their own kind, with -1 for none.
export type PlayerMessage =
	| {type: 'PLAYER_OPEN'; payload: PlayerStream}
	| {type: 'PLAYER_CLOSE' | 'PLAYER_PLAY' | 'PLAYER_PAUSE'; payload: {session: number}}
	| {type: 'PLAYER_SEEK'; payload: {session: number; seconds: number}}
	| {type: 'PLAYER_SET_VOLUME'; payload: {session: number; volume: number; muted: boolean}}
	| {type: 'PLAYER_ZOOM'; payload: {session: number; zoom: 'fit' | 'fill' | 'stretch'}}
	| {type: 'PLAYER_SELECT_AUDIO'; payload: {session: number; index: number}}
	| {type: 'PLAYER_SELECT_SUBTITLE'; payload: {session: number; second: boolean; index: number}}
	| {type: 'PLAYER_SUBTITLE_FILE'; payload: {session: number; second: boolean; url: string}}
	| {type: 'PLAYER_SUBTITLE_DELAY'; payload: {session: number; second: boolean; seconds: number}}
	| {type: 'PLAYER_SUBTITLE_STYLE'; payload: SubtitleStyle & {session: number; second: boolean}}
	// The share of the picture's height the page covers from the bottom, and whether it covers all of it.
	| {type: 'PLAYER_COVERED'; payload: {session: number; clearance: number; hidden: boolean}}
	// A font file in base64 that a style can name from here on.
	| {type: 'PLAYER_FONT'; payload: {name: string; data: string}};

export interface PlayerStream {
	session: number;
	url: string;
	startSeconds: number;
	autoplay: boolean;
	volume: number;
	muted: boolean;
	// Plays without a picture, beside whatever else does. Only one stream at a time has a picture.
	sound: boolean;
	live: boolean;
}

// Sizes are in lines of a picture 720 lines tall and colors are 0xAARRGGBB. An empty font is the app's own.
export interface SubtitleStyle {
	font: string;
	bold: boolean;
	size: number;
	color: number;
	outlineColor: number;
	outline: number;
	boxed: boolean;
	backColor: number;
	shadow: number;
	blur: number;
	margin: number;
	scriptScale: number;
}

// What the shell needs to report a stop on the page's behalf.
export interface PlaybackSession {
	stopUrl: string;
	headers: Record<string, string>;
	body: string;
}

// A YouTube manifest the page can't read itself, and the shell's answer, where a
// status of 0 means it couldn't be read at all.
export interface ManifestRequest {
	id: number;
	url: string;
}

export interface ManifestAnswer {
	id: number;
	status: number;
	body: string;
}

// A request the page's CORS rules would hold the answer back from, and the shell's answer, where a status of 0 means
// nothing answered.
export interface HttpRequest {
	id: number;
	url: string;
	method: string;
	headers: Record<string, string>;
	body: string | null;
	timeoutMs: number;
}

export interface HttpAnswer {
	id: number;
	status: number;
	headers?: Record<string, string>;
	body: string;
}

// Shell to page
export type ShellMessage =
	| {type: 'APP_STATE'; payload: {state: string}}
	| {type: 'KEY'; payload: {key: string; action: 'down' | 'up'}}
	| {type: 'NETWORK'; payload: {connected: boolean; ip: string | null}}
	| {type: 'DISPLAY_CHANGED'; payload: {connected: boolean}}
	| {type: 'MANIFEST'; payload: ManifestAnswer}
	| {type: 'HTTP_RESPONSE'; payload: HttpAnswer}
	| {type: 'PLAYER_EVENT'; payload: PlayerEvent};

// Positions and lengths are in seconds.
export type PlayerEvent =
	// The video view can take a stream from here on.
	| {event: 'surface'}
	// Playback can go on up to buffered with what's already read. A stream that ended can't seek back, it has to be opened again.
	| {event: 'opened' | 'loadeddata' | 'playing' | 'paused' | 'waiting' | 'timeupdate' | 'seeked' | 'ended' | 'subtitleFailed' | 'audioUnsupported' | 'audioWaiting' | 'audioResumed'; session: number; position: number; duration: number | null; buffered: number}
	// The code is one of MediaError's.
	| {event: 'error'; session: number; code: number; message: string};

interface Envelope {
	v: number;
	type: string;
	payload?: unknown;
}

export const parsePageMessage = (raw: string): PageMessage | null => {
	let envelope: Envelope;
	try {
		envelope = JSON.parse(raw);
	} catch (e) {
		return null;
	}
	if (!envelope || envelope.v !== BRIDGE_VERSION || typeof envelope.type !== 'string') return null;
	return {type: envelope.type, payload: envelope.payload} as PageMessage;
};

// A script for WebView.injectJavaScript that hands the page one message.
export const toPageScript = (message: ShellMessage): string => {
	const detail = JSON.stringify({v: BRIDGE_VERSION, ...message});
	return `window.dispatchEvent(new CustomEvent(${JSON.stringify(PAGE_EVENT)}, {detail: ${detail}})); true;`;
};

// The host and port of a web address, as the page names a server the user trusts.
export const hostOf = (url: string): string => (url.match(/^https?:\/\/([^/?#]+)/i) || [])[1] || '';

// Runs before any page code, so the app can read the device and its address
// synchronously at boot instead of waiting on a message round trip.
export const bootScript = (data: object): string =>
	`window.__MOONFIN_VEGA__ = ${JSON.stringify({v: BRIDGE_VERSION, ...data})}; true;`;
