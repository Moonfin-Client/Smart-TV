// The shell's side of native/player.cpp. Its two views only exist in a build with the engine.
import codegenNativeCommands from '@amazon-devices/react-native-kepler/Libraries/Utilities/codegenNativeCommands';
import registerGeneratedViewConfig from '@amazon-devices/react-native-kepler/Libraries/Utilities/registerGeneratedViewConfig';
import type {ElementRef} from 'react';
import type {HostComponent, NativeSyntheticEvent, ViewProps} from 'react-native';
import {hostOf} from './bridge';
import type {PlayerEvent, PlayerMessage, SubtitleStyle} from './bridge';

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
	// Every stream closes without an event when the app goes to the background.
	open: (view: VideoRef, session: number, url: string, startSeconds: number, autoplay: boolean, volume: number, muted: boolean, sound: boolean, audio: number, live: boolean, untrusted: boolean) => void;
	close: (view: VideoRef, session: number) => void;
	play: (view: VideoRef, session: number) => void;
	pause: (view: VideoRef, session: number) => void;
	seek: (view: VideoRef, session: number, seconds: number) => void;
	setVolume: (view: VideoRef, session: number, volume: number, muted: boolean) => void;
	setRate: (view: VideoRef, session: number, rate: number) => void;
	setZoom: (view: VideoRef, session: number, zoom: string) => void;
	selectAudio: (view: VideoRef, session: number, index: number) => void;
	selectSubtitle: (view: VideoRef, session: number, second: boolean, index: number) => void;
	openSubtitle: (view: VideoRef, session: number, second: boolean, url: string, untrusted: boolean) => void;
	setSubtitleDelay: (view: VideoRef, session: number, second: boolean, seconds: number) => void;
	setSubtitleStyle: (view: VideoRef, session: number, second: boolean, style: SubtitleStyle) => void;
	setSubtitleClearance: (view: VideoRef, session: number, share: number) => void;
	addFont: (view: VideoRef, name: string, data: string) => void;
}

// The build only takes commands under this name.
export const Commands = codegenNativeCommands<PlayerCommands>({
	supportedCommands: [
		'open', 'close', 'play', 'pause', 'seek', 'setVolume', 'setRate', 'setZoom', 'selectAudio', 'selectSubtitle',
		'openSubtitle', 'setSubtitleDelay', 'setSubtitleStyle', 'setSubtitleClearance', 'addFont'
	]
});

// Hands the player what the page asked of it. A server's own certificate is only taken from the hosts the user allowed.
export const runPlayerMessage = (view: VideoRef, {type, payload}: PlayerMessage, allowedHosts: Set<string>) => {
	switch (type) {
		case 'PLAYER_OPEN': {
			const {session, url, startSeconds, autoplay, volume, muted, sound, audio, live} = payload;
			return Commands.open(view, session, url, startSeconds, autoplay, volume, muted, sound, audio, live, allowedHosts.has(hostOf(url)));
		}
		case 'PLAYER_CLOSE':
			return Commands.close(view, payload.session);
		case 'PLAYER_PLAY':
			return Commands.play(view, payload.session);
		case 'PLAYER_PAUSE':
			return Commands.pause(view, payload.session);
		case 'PLAYER_SEEK':
			return Commands.seek(view, payload.session, payload.seconds);
		case 'PLAYER_SET_VOLUME':
			return Commands.setVolume(view, payload.session, payload.volume, payload.muted);
		case 'PLAYER_ZOOM':
			return Commands.setZoom(view, payload.session, payload.zoom);
		case 'PLAYER_SELECT_AUDIO':
			return Commands.selectAudio(view, payload.session, payload.index);
		case 'PLAYER_SELECT_SUBTITLE':
			return Commands.selectSubtitle(view, payload.session, payload.second, payload.index);
		case 'PLAYER_SUBTITLE_FILE':
			return Commands.openSubtitle(view, payload.session, payload.second, payload.url, allowedHosts.has(hostOf(payload.url)));
		case 'PLAYER_SUBTITLE_DELAY':
			return Commands.setSubtitleDelay(view, payload.session, payload.second, payload.seconds);
		case 'PLAYER_SUBTITLE_STYLE': {
			const {session, second, ...style} = payload;
			return Commands.setSubtitleStyle(view, session, second, style);
		}
		case 'PLAYER_COVERED':
			return Commands.setSubtitleClearance(view, payload.session, payload.clearance);
		case 'PLAYER_FONT':
			return Commands.addFont(view, payload.name, payload.data);
	}
};
