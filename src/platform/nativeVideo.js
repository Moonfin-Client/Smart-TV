// A video or audio element that plays through the host's own player.
//
// The player takes a real video element and talks to it as any page would: it sets
// src, calls play, reads currentTime and listens for timeupdate. This one is a real
// element in the page, so it can be placed, styled and listened to, but what it's
// asked to do goes to the host's player behind the WebView, and what the player
// reports comes back as the element's own events. It never loads anything itself.
//
// The page draws over the player, so while the element is on the page everything
// behind it is made clear, and put back the moment it's taken off.
const CLEAR_CLASS = 'moonfin-native-video';
const CLEAR_STYLE_ID = 'moonfin-native-video-style';
const CLOSE_WAIT_MS = 300;

const HAVE_NOTHING = 0;
const HAVE_METADATA = 1;
const HAVE_CURRENT_DATA = 2;
const HAVE_ENOUGH_DATA = 4;
const NETWORK_EMPTY = 0;
const NETWORK_IDLE = 1;
const NETWORK_LOADING = 2;
const NETWORK_NO_SOURCE = 3;

const PLAYS_NATIVELY = /^(application\/(x-mpegurl|vnd\.apple\.mpegurl)|video\/(mp4|x-matroska|quicktime|webm|mp2t)|audio\/)/i;

const stripFragment = (url) => {
	const match = /^(.*?)#t=([\d.]+)$/.exec(url || '');
	return match ? {url: match[1], startSeconds: Number(match[2]) || 0} : {url: url || '', startSeconds: 0};
};

const define = (target, name, descriptor) => Object.defineProperty(target, name, {configurable: true, enumerable: true, ...descriptor});

// A host can have a stream open for each element, so no two share a number.
let nextSession = 1;

const createFacade = (hostPlayer, tag) => {
	const video = document.createElement(tag);
	video.setAttribute('playsinline', '');
	video.style.position = 'absolute';
	video.style.width = '100%';
	video.style.height = '100%';
	video.style.left = '0';
	video.style.top = '0';
	video.style.display = 'block';

	const state = {
		session: 0,
		src: '',
		startSeconds: 0,
		position: 0,
		positionAt: 0,
		duration: NaN,
		paused: true,
		seeking: false,
		ended: false,
		moving: false,
		readyState: HAVE_NOTHING,
		networkState: NETWORK_EMPTY,
		error: null,
		naturalWidth: 0,
		naturalHeight: 0,
		buffered: [],
		tracks: [],
		selectedTrack: -1,
		volume: 1,
		muted: false,
		subtitle: -1,
		autoplay: false,
		playing: [],
		closing: Promise.resolve()
	};

	const fire = (name) => video.dispatchEvent(new Event(name));
	const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

	const settlePlays = (ok) => {
		const waiting = state.playing;
		state.playing = [];
		waiting.forEach(({resolve, reject}) => (ok ? resolve() : reject(new DOMException('The play() request was interrupted', 'AbortError'))));
	};

	const setPosition = (seconds) => {
		state.position = Number(seconds) || 0;
		state.positionAt = now();
	};

	const trackList = (entries) => entries.map((entry, index) => {
		const track = {id: String(entry.id || index), language: entry.language || '', label: entry.label || '', kind: 'main'};
		define(track, 'enabled', {
			get: () => state.selectedTrack === index,
			set: (on) => {
				if (!on || state.selectedTrack === index) return;
				state.selectedTrack = index;
				hostPlayer.selectAudio(state.session, index);
			}
		});
		return track;
	});

	const takeTracks = (payload) => {
		state.selectedTrack = Number.isInteger(payload.selectedAudio) ? payload.selectedAudio : -1;
		state.tracks = trackList(Array.isArray(payload.audioTracks) ? payload.audioTracks : []);
	};

	const showsPicture = () => {
		if (state.readyState >= HAVE_ENOUGH_DATA) return;
		state.readyState = HAVE_ENOUGH_DATA;
		fire('loadeddata');
		fire('canplay');
	};

	const onEvent = (payload) => {
		if (!payload || payload.session !== state.session) return;
		switch (payload.event) {
			case 'opened':
				state.duration = payload.duration === null ? Infinity : (Number(payload.duration) || 0);
				state.naturalWidth = payload.width || 0;
				state.naturalHeight = payload.height || 0;
				state.readyState = HAVE_METADATA;
				state.networkState = NETWORK_IDLE;
				takeTracks(payload);
				fire('loadedmetadata');
				break;
			// A stream opened paused has its first picture up.
			case 'loadeddata':
				showsPicture();
				break;
			case 'playing':
				setPosition(payload.position);
				state.moving = true;
				state.ended = false;
				showsPicture();
				if (state.paused) {
					state.paused = false;
					fire('play');
				}
				fire('playing');
				settlePlays(true);
				break;
			case 'paused':
				setPosition(payload.position);
				state.moving = false;
				if (!state.paused) {
					state.paused = true;
					fire('pause');
				}
				break;
			case 'waiting':
				setPosition(payload.position);
				state.moving = false;
				state.readyState = Math.min(state.readyState, HAVE_CURRENT_DATA);
				fire('waiting');
				break;
			case 'timeupdate':
				setPosition(payload.position);
				if (Array.isArray(payload.buffered)) state.buffered = payload.buffered;
				if (payload.duration !== undefined && payload.duration !== null) state.duration = Number(payload.duration) || state.duration;
				fire('timeupdate');
				break;
			case 'seeked':
				setPosition(payload.position);
				state.seeking = false;
				fire('seeked');
				fire('timeupdate');
				break;
			case 'ended':
				setPosition(payload.position);
				if (video.loop) {
					state.startSeconds = 0;
					open();
					break;
				}
				state.moving = false;
				state.ended = true;
				state.paused = true;
				fire('pause');
				fire('ended');
				break;
			case 'subtitleFailed':
				fire('subtitleerror');
				break;
			case 'audioUnsupported':
			case 'audioWaiting':
			case 'audioResumed':
				fire(payload.event.toLowerCase());
				break;
			case 'audioTracks':
				takeTracks(payload);
				break;
			case 'natural':
				state.naturalWidth = payload.width || 0;
				state.naturalHeight = payload.height || 0;
				fire('resize');
				break;
			case 'error':
				state.error = {code: Number(payload.code) || 4, message: payload.message || ''};
				state.networkState = NETWORK_NO_SOURCE;
				state.moving = false;
				state.seeking = false;
				settlePlays(false);
				fire('error');
				break;
			default:
				break;
		}
	};
	hostPlayer.onPlayerEvent(onEvent);

	const open = () => {
		if (state.session) hostPlayer.closeStream(state.session).catch(() => {});
		const {src: url, startSeconds} = state;
		state.session = nextSession++;
		state.position = startSeconds;
		state.positionAt = now();
		state.duration = NaN;
		state.seeking = false;
		state.ended = false;
		state.moving = false;
		state.readyState = HAVE_NOTHING;
		state.networkState = NETWORK_LOADING;
		state.error = null;
		state.naturalWidth = 0;
		state.naturalHeight = 0;
		state.buffered = [];
		state.tracks = [];
		state.selectedTrack = -1;
		const hls = /^application\/(x-mpegurl|vnd\.apple\.mpegurl)$/i.test(video.type || '') || /\.m3u8(\?|$)/i.test(url);
		hostPlayer.openStream(state.session, {url, hls, startSeconds, autoplay: !state.paused || state.autoplay, volume: state.volume, muted: state.muted, subtitle: state.subtitle}).catch((err) => {
			onEvent({session: state.session, event: 'error', code: 2, message: err.message});
		});
	};

	const close = () => {
		const session = state.session;
		state.session = 0;
		state.readyState = HAVE_NOTHING;
		state.networkState = NETWORK_EMPTY;
		state.moving = false;
		state.paused = true;
		state.duration = NaN;
		settlePlays(false);
		if (session) state.closing = hostPlayer.closeStream(session).catch(() => {});
	};

	define(video, 'src', {
		get: () => state.src,
		set: (value) => {
			// As with any media element, a new address ends what was playing.
			close();
			const {url, startSeconds} = stripFragment(String(value || ''));
			state.src = url;
			state.startSeconds = startSeconds;
		}
	});
	define(video, 'currentSrc', {get: () => state.src});
	const prototype = window.HTMLVideoElement.prototype;
	define(video, 'setAttribute', {value: (name, value) => (name === 'src' ? (video.src = value) : prototype.setAttribute.call(video, name, value))});
	define(video, 'getAttribute', {value: (name) => (name === 'src' ? state.src || null : prototype.getAttribute.call(video, name))});
	define(video, 'removeAttribute', {value: (name) => (name === 'src' ? (video.src = '') : prototype.removeAttribute.call(video, name))});
	define(video, 'load', {
		value: () => {
			if (!state.src) return;
			if (/^(blob|mediasource):/i.test(state.src)) {
				// hls.js would feed the element itself, which the host's player can't take.
				const session = nextSession++;
				state.session = session;
				setTimeout(() => onEvent({session, event: 'error', code: 4, message: 'The native player takes no MediaSource'}), 0);
				return;
			}
			open();
		}
	});
	define(video, 'play', {
		value: () => new Promise((resolve, reject) => {
			state.playing.push({resolve, reject});
			if (!state.session) {
				if (state.src) open();
				else {
					settlePlays(false);
					return;
				}
			}
			if (state.paused) {
				state.paused = false;
				setTimeout(() => fire('play'), 0);
			}
			hostPlayer.play(state.session);
		})
	});
	define(video, 'pause', {
		value: () => {
			if (!state.paused) {
				state.paused = true;
				fire('pause');
			}
			if (state.session) hostPlayer.pause(state.session);
		}
	});
	define(video, 'currentTime', {
		get: () => {
			if (!state.moving || state.seeking) return state.position;
			const elapsed = (now() - state.positionAt) / 1000;
			return Number.isFinite(state.duration) ? Math.min(state.duration, state.position + elapsed) : state.position + elapsed;
		},
		set: (value) => {
			let seconds = Math.max(0, Number(value) || 0);
			if (Number.isFinite(state.duration)) seconds = Math.min(seconds, state.duration);
			setPosition(seconds);
			if (!state.session) {
				state.startSeconds = seconds;
				return;
			}
			state.seeking = true;
			fire('seeking');
			hostPlayer.seek(state.session, seconds);
		}
	});
	define(video, 'duration', {get: () => state.duration});
	define(video, 'paused', {get: () => state.paused});
	define(video, 'seeking', {get: () => state.seeking});
	define(video, 'ended', {get: () => state.ended});
	define(video, 'readyState', {get: () => state.readyState});
	define(video, 'networkState', {get: () => state.networkState});
	define(video, 'error', {get: () => state.error});
	define(video, 'videoWidth', {get: () => state.naturalWidth});
	define(video, 'videoHeight', {get: () => state.naturalHeight});
	define(video, 'buffered', {
		get: () => ({
			length: state.buffered.length,
			start: (index) => state.buffered[index][0],
			end: (index) => state.buffered[index][1]
		})
	});
	define(video, 'audioTracks', {get: () => state.tracks});
	define(video, 'volume', {
		get: () => state.volume,
		set: (value) => {
			state.volume = Math.max(0, Math.min(1, Number(value) || 0));
			if (state.session) hostPlayer.setVolume(state.session, state.volume, state.muted);
		}
	});
	define(video, 'muted', {
		get: () => state.muted,
		set: (value) => {
			state.muted = !!value;
			if (state.session) hostPlayer.setVolume(state.session, state.volume, state.muted);
		}
	});
	define(video, 'defaultMuted', {get: () => false, set: () => {}});
	define(video, 'autoplay', {get: () => state.autoplay, set: (value) => { state.autoplay = !!value; }});
	define(video, 'playbackRate', {get: () => 1, set: () => {}});
	define(video, 'canPlayType', {value: (type) => (PLAYS_NATIVELY.test(type || '') ? 'probably' : '')});
	define(video, 'getVideoPlaybackQuality', {value: () => ({droppedVideoFrames: 0, totalVideoFrames: 0, corruptedVideoFrames: 0, creationTime: now()})});

	video.closeNative = () => {
		video.pause();
		video.src = '';
		return Promise.race([state.closing, new Promise((resolve) => setTimeout(resolve, CLOSE_WAIT_MS))]);
	};
	// Lets go of the stream for now. Playing again opens it where it was.
	video.leaveNative = () => {
		if (!state.session) return;
		const at = video.currentTime;
		video.pause();
		close();
		setPosition(at);
		state.startSeconds = at;
	};
	video.sessionNative = () => state.session;
	// Which of the file's subtitle tracks the host draws, kept across reopens of the stream
	video.selectSubtitleNative = (index) => {
		state.subtitle = Number.isInteger(index) ? index : -1;
		if (state.session) hostPlayer.selectSubtitle(state.session, state.subtitle);
		return true;
	};
	return video;
};

// Everything from the element up to the page goes clear while it's on the page.
const clearBehind = (video) => {
	if (!document.getElementById(CLEAR_STYLE_ID)) {
		const style = document.createElement('style');
		style.id = CLEAR_STYLE_ID;
		style.textContent = `html.${CLEAR_CLASS}, html.${CLEAR_CLASS} body { background: transparent !important; }`;
		document.head.appendChild(style);
	}
	const cleared = [];
	for (let node = video.parentElement; node && node !== document.documentElement; node = node.parentElement) {
		cleared.push({node, background: node.style.background, backgroundColor: node.style.backgroundColor});
		node.style.background = 'transparent';
		node.style.backgroundColor = 'transparent';
	}
	document.documentElement.classList.add(CLEAR_CLASS);

	let observer = null;
	const restore = () => {
		observer.disconnect();
		cleared.forEach(({node, background, backgroundColor}) => {
			node.style.background = background;
			node.style.backgroundColor = backgroundColor;
		});
		document.documentElement.classList.remove(CLEAR_CLASS);
	};
	observer = new window.MutationObserver(() => {
		if (!video.isConnected) restore();
	});
	observer.observe(video.parentElement, {childList: true});
};

// The page's one element over a host's player. Its events come from player.onPlayerEvent.
export const createNativeVideo = (player) => {
	let element = null;
	return {
		getElement: () => {
			if (!element) element = createFacade(player, 'video');
			window.requestAnimationFrame(() => {
				if (element.isConnected && !document.documentElement.classList.contains(CLEAR_CLASS)) clearBehind(element);
			});
			return element;
		},
		isElement: (candidate) => !!candidate && candidate === element,
		// The open stream's session, 0 for none
		session: () => element?.sessionNative() || 0,
		close: () => element.closeNative(),
		// Where the page laid the element out, in its own pixels
		box: () => {
			const px = (value) => parseFloat(value) || 0;
			const {left, top, width, height} = element.style;
			return {x: px(left), y: px(top), width: px(width), height: px(height)};
		}
	};
};

// An element for sound alone, which leaves the page as it is.
export const createNativeSound = (player) => createFacade(player, 'audio');
