// The Prismatic Engine behind the page's media elements, see ../engineVideo.js. The shell
// has it in a build that was given the engine, and doesn't answer the page's messages.
import {createEngineVideo} from '../engineVideo';
import {bootData, onShellMessage, postToShell} from './bridge';

// Whether the build has the engine, and whether the app started with it on.
export const nativePlayerAvailable = () => bootData()?.nativePlayerAvailable === true;
export const isNativePlayerEnabled = () => bootData()?.nativePlayer === true;

export const {
	getNativeVideoElement,
	isNativeVideoElement,
	closeNativeVideo,
	createNativeSoundElement,
	describeNextStream,
	showNativeSubtitle,
	zoomNativeVideo,
	layNativeSubtitles
} = createEngineVideo({
	askShell: async (type, payload) => {
		if (!postToShell(type, payload)) throw new Error('No shell to ask');
	},
	onShellMessage,
	postToShell
});
