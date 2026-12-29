// The shell's side of native/player.cpp. Its two views only exist in a build with the engine.
import codegenNativeCommands from '@amazon-devices/react-native-kepler/Libraries/Utilities/codegenNativeCommands';
import registerGeneratedViewConfig from '@amazon-devices/react-native-kepler/Libraries/Utilities/registerGeneratedViewConfig';
import type {ElementRef} from 'react';
import type {HostComponent, NativeSyntheticEvent, ViewProps} from 'react-native';

// Positions and lengths are in seconds. The session is the number the stream was opened with.
export type PlayerEvent =
	// The video view can take a stream from here on.
	| {event: 'surface'}
	// Playback can go on up to buffered with what's already read. A stream that ended can't seek back, it has to be opened again.
	| {event: 'opened' | 'playing' | 'paused' | 'waiting' | 'timeupdate' | 'seeked' | 'ended'; session: number; position: number; duration: number | null; buffered: number}
	// The code is one of MediaError's.
	| {event: 'error'; session: number; code: number; message: string};

interface VideoProps extends ViewProps {
	onPlayerEvent?: (event: NativeSyntheticEvent<PlayerEvent>) => void;
}

registerGeneratedViewConfig('MoonfinVideo', {
	uiViewClassName: 'MoonfinVideo',
	directEventTypes: {topPlayerEvent: {registrationName: 'onPlayerEvent'}},
	validAttributes: {onPlayerEvent: true}
});
registerGeneratedViewConfig('MoonfinSubtitles', {uiViewClassName: 'MoonfinSubtitles', validAttributes: {}});

export const MoonfinVideo = 'MoonfinVideo' as unknown as HostComponent<VideoProps>;
// Goes after the web view, at the place and size of the video view.
export const MoonfinSubtitles = 'MoonfinSubtitles' as unknown as HostComponent<ViewProps>;

type VideoRef = ElementRef<typeof MoonfinVideo>;

interface PlayerCommands {
	// The stream closes without an event when the app goes to the background.
	open: (view: VideoRef, session: number, url: string, startSeconds: number, autoplay: boolean, volume: number, muted: boolean, subtitle: number, live: boolean) => void;
	close: (view: VideoRef, session: number) => void;
	play: (view: VideoRef, session: number) => void;
	pause: (view: VideoRef, session: number) => void;
	seek: (view: VideoRef, session: number, seconds: number) => void;
	setVolume: (view: VideoRef, session: number, volume: number, muted: boolean) => void;
	setRate: (view: VideoRef, session: number, rate: number) => void;
	// Tracks count from 0 within their own kind, and -1 turns the subtitles off.
	selectAudio: (view: VideoRef, session: number, index: number) => void;
	selectSubtitle: (view: VideoRef, session: number, index: number) => void;
}

// The build only takes commands under this name.
export const Commands = codegenNativeCommands<PlayerCommands>({
	supportedCommands: ['open', 'close', 'play', 'pause', 'seek', 'setVolume', 'setRate', 'selectAudio', 'selectSubtitle']
});
