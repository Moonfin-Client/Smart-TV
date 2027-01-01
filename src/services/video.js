import {getPlatform} from '../platform';
import {resolvePlatformModule} from './platformModule';

let impl;
let loadPromise = null;

const loadImpl = () => {
	if (impl) return Promise.resolve(impl);
	if (loadPromise) return loadPromise;
	loadPromise = resolvePlatformModule('video').then((loaded) => {
		impl = loaded;
		return impl;
	});
	return loadPromise;
};

loadImpl();

export const initVideo = () => loadImpl();

export const getPlayMethod = (...args) => impl.getPlayMethod(...args);
export const getMimeType = (...args) => impl.getMimeType(...args);
export const canRenderEmbeddedPgsInBand = (...args) => impl.canRenderEmbeddedPgsInBand(...args);
export const isAudioStreamPlayable = (...args) => impl.isAudioStreamPlayable(...args);
// Tizen holds some audio back inside a video, and the other platforms answer as they do for audio alone.
export const isVideoAudioPlayable = (...args) => (impl.isVideoAudioPlayable || impl.isAudioStreamPlayable)(...args);
export const setDisplayWindow = (...args) => impl.setDisplayWindow(...args);
export const registerAppStateObserver = (...args) => impl.registerAppStateObserver(...args);
export const keepScreenOn = (...args) => impl.keepScreenOn(...args);
export const cleanupVideoElement = (...args) => impl.cleanupVideoElement(...args);
export const setupVisibilityHandler = (...args) => impl.setupVisibilityHandler(...args);
export const waitForDecoderRelease = (...args) => impl.waitForDecoderRelease(...args);
export const getSharedVideoElement = (...args) => impl.getSharedVideoElement(...args);
export const leavesPlayerInBackground = () => !!impl.leavesPlayerInBackground;
export const resumesAfterFirstFrame = (mediaSource) => !!impl.resumesAfterFirstFrame?.(mediaSource);
export const notePlaybackError = (...args) => impl?.notePlaybackError?.(...args);
// A platform with more than one player of its own picks the one for a film by its session, ahead
// of everything else it's asked about it.
export const chooseHostPlayer = (session) => impl?.chooseHostPlayer?.(session || {});
// Tells a platform with a player of its own what's about to play, and what that player then
// does with the sound.
export const chooseHostReader = (...args) => impl?.chooseHostReader?.(...args);
// A platform whose page can't read YouTube's manifests has its host read them.
export const readTrailerManifest = (url) => (impl?.readTrailerManifest ? impl.readTrailerManifest(url) : Promise.resolve(null));
export const getHostAudioOutput = async () => (impl?.getHostAudioOutput ? impl.getHostAudioOutput() : null);
// The HDR mode a platform's own player put the display in for what's playing.
export const getHostDisplay = () => impl?.getHostDisplay?.() || null;
// A hidden element for music and theme songs, which the platform's own player plays where it can.
export const createSoundElement = () => {
	const sound = impl?.createSoundElement?.() || document.createElement('audio');
	sound.style.display = 'none';
	document.body.appendChild(sound);
	return sound;
};
// Whether the platform's own player reads playlists, which leaves hls.js out.
export const playsHlsInHost = () => !!impl?.playsHlsInHost?.();
// A platform whose own player draws a subtitle format, out of the file it plays or one of the
// subtitle's own, and the calls that put a track on, with null for none. film is the media source
// when it plays as it is.
export const rendersSubtitleInHost = (codec, inFile, film) => !!impl?.rendersSubtitleInHost?.(codec, inFile, film);
export const showHostSubtitle = (video, source) => !!impl?.showHostSubtitle?.(video, source);
export const showSecondHostSubtitle = (source) => impl?.showSecondHostSubtitle?.(source);
// A platform whose own player draws all of them, over the page, and what they go by.
export const drawsSubtitlesInHost = () => !!impl?.drawsSubtitlesInHost?.();
export const layHostSubtitles = (layout) => impl?.layHostSubtitles?.(layout);
// Whether a platform's own player shows this picture whole where the zoom would cut it.
export const keepsPictureWhole = () => !!impl?.keepsPictureWhole?.();

// Only Xbox hands the page its controller as keys as well, which a game reading the
// controller itself would get twice.
export const giveControllerToGame = (given) => impl?.giveControllerToGame?.(given);

// Only webOS has a service bridge to bring up before the player can use it.
export const initPlayerPlatform = () => (impl.initLunaAPI ? impl.initLunaAPI() : Promise.resolve(false));

const LIFECYCLE_SETUP = {tizen: 'setupTizenLifecycle', webos: 'setupWebOSLifecycle', vega: 'setupVegaLifecycle', xbox: 'setupXboxLifecycle', vidaa: 'setupVidaaLifecycle'};

// Asked for before the platform module has loaded, so a caller that tears down first is
// caught by the flag rather than by a remover for a handler that never went on.
export const setupPlatformLifecycle = (onRelaunch) => {
	let remove;
	let cancelled = false;

	loadImpl().then((loaded) => {
		if (cancelled) return;
		const setup = LIFECYCLE_SETUP[getPlatform()];
		remove = setup && loaded[setup]?.(onRelaunch);
	}).catch(() => {});

	return () => {
		cancelled = true;
		remove?.();
	};
};
