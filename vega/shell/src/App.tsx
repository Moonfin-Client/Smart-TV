// The React Native shell that hosts the Moonfin web app on Vega OS.
//
// The app itself is the SolidTV build under assets/, loaded into the Vega WebView.
// This shell only does what a page can't: it reports the device and its address,
// forwards app state and the keys the WebView swallows, reads the YouTube trailer
// manifests and the Plex answers the page isn't allowed to, sends the playback stop report when the app
// goes to the background, and exits the app. With the Prismatic Engine turned on it also lays the video
// under the page and the subtitles over it.
import {WebView} from '@amazon-devices/webview';
import type {OnSslErrorCallback, SslErrorData, WebViewErrorEvent, WebViewMessageEvent} from '@amazon-devices/webview/dist/types/WebViewTypes';
import {useNetInfo} from '@amazon-devices/keplerscript-netmgr-lib';
import * as React from 'react';
import {useCallback, useEffect, useRef, useState} from 'react';
import {BackHandler, Image, NativeSyntheticEvent, StyleSheet, View, ViewStyle} from 'react-native';
import {
	HWEvent,
	useHideSplashScreenCallback,
	useKeplerAppStateManager,
	usePreventHideSplashScreen,
	useTVEventHandler
} from '@amazon-devices/react-native-kepler';
import {bootScript, hostOf, parsePageMessage, toPageScript, PlayerEvent, ShellMessage} from './bridge';
import {BootData, collectBootData} from './bootData';
import {sendStopReport, setPlaybackSession, stopInBackground} from './playbackSession';
import {readManifest} from './youtubeManifest';
import {MoonfinSubtitles, MoonfinVideo, runPlayerMessage} from './player';
import {savePlayerChoice} from './playerChoice';
import {httpRequest} from './httpRequest';

// The WebView handles the back key itself and passes no menu key to the page.
const FORWARDED_KEYS: Record<string, string> = {menu: 'Menu'};

export const App = () => {
	const webRef = useRef<React.ElementRef<typeof WebView>>(null);
	const [boot, setBoot] = useState<BootData | null>(null);
	const insecureHosts = useRef(new Set<string>());
	const videoRef = useRef<React.ElementRef<typeof MoonfinVideo>>(null);
	const [hasSurface, setHasSurface] = useState(false);
	const [loaded, setLoaded] = useState(false);
	const [covered, setCovered] = useState(false);
	const [place, setPlace] = useState<ViewStyle>();
	const player = !!boot?.nativePlayer;

	usePreventHideSplashScreen();
	const hideSplashScreen = useHideSplashScreenCallback();
	const appState = useKeplerAppStateManager();
	const netInfo = useNetInfo();

	const send = useCallback((message: ShellMessage) => {
		webRef.current?.injectJavaScript(toPageScript(message));
	}, []);

	useEffect(() => {
		collectBootData().then(setBoot);
	}, []);

	// The video view gets no surface under the system's splash screen, so the app shows the same picture itself.
	useEffect(() => {
		if (player || loaded) hideSplashScreen();
	}, [player, loaded, hideSplashScreen]);

	useEffect(() => {
		const change = appState.addEventListener('change', (state) => {
			if (state === 'background') stopInBackground();
			send({type: 'APP_STATE', payload: {state: String(state)}});
		});
		const display = appState.addEventListener('displayChange', (state) => {
			send({type: 'DISPLAY_CHANGED', payload: {connected: state === 'displayConnected'}});
		});
		return () => {
			change.remove();
			display.remove();
		};
	}, [appState, send]);

	useEffect(() => {
		if (!boot) return;
		const details = netInfo.details as {ipAddress?: string | null} | null;
		send({type: 'NETWORK', payload: {connected: netInfo.isConnected === true, ip: details?.ipAddress || null}});
	}, [boot, netInfo, send]);

	useTVEventHandler((event: HWEvent) => {
		const key = FORWARDED_KEYS[event.eventType];
		if (key) send({type: 'KEY', payload: {key, action: event.eventKeyAction === 1 ? 'up' : 'down'}});
	});

	const onMessage = useCallback((event: WebViewMessageEvent) => {
		const message = parsePageMessage(event.nativeEvent.data);
		if (!message) return;
		switch (message.type) {
			case 'EXIT_APP':
				BackHandler.exitApp();
				break;
			case 'PLAYER_CHOICE':
				savePlayerChoice(message.payload.on);
				break;
			case 'LOG':
				console.log('[moonfin]', JSON.stringify(message.payload));
				break;
			case 'ALLOW_INSECURE_HOST':
				insecureHosts.current.add(message.payload.host);
				break;
			case 'PLAYBACK_SESSION':
				setPlaybackSession(message.payload);
				break;
			case 'PLAYBACK_STOP':
				sendStopReport(message.payload);
				break;
			case 'READ_MANIFEST':
				readManifest(message.payload).then((answer) => send({type: 'MANIFEST', payload: answer}));
				break;
			case 'HTTP_REQUEST':
				httpRequest(message.payload).then((answer) => send({type: 'HTTP_RESPONSE', payload: answer}));
				break;
			case 'PLAYER_SET_RECT': {
				const {x, y, width, height} = message.payload;
				setPlace({left: `${x}%`, top: `${y}%`, width: `${width}%`, height: `${height}%`});
				break;
			}
			default:
				if (message.type === 'PLAYER_COVERED') setCovered(message.payload.hidden);
				if (videoRef.current) runPlayerMessage(videoRef.current, message, insecureHosts.current);
		}
	}, [send]);

	const onPlayerEvent = useCallback(({nativeEvent}: NativeSyntheticEvent<PlayerEvent>) => {
		if (nativeEvent.event === 'surface') setHasSurface(true);
		else send({type: 'PLAYER_EVENT', payload: nativeEvent});
	}, [send]);

	// Self signed servers are the user's call, made in the app's settings.
	const onSslError = useCallback((error: SslErrorData, callback: OnSslErrorCallback) => {
		if (insecureHosts.current.has(hostOf(error.url))) callback.proceed();
		else callback.cancel();
	}, []);

	const onError = useCallback(({nativeEvent}: WebViewErrorEvent) => {
		console.error(`[moonfin] page error ${nativeEvent.code} at ${nativeEvent.url}: ${nativeEvent.description}`);
	}, []);

	// The layers stack in the order they're made, so the page waits for the surface it goes over.
	return (
		<View style={styles.container}>
			{player && <MoonfinVideo ref={videoRef} style={[StyleSheet.absoluteFill, place]} onPlayerEvent={onPlayerEvent} />}
			{boot && (hasSurface || !player) && <WebView
				ref={webRef}
				style={player ? styles.overVideo : styles.webview}
				source={{uri: 'file:///pkg/assets/index.html'}}
				injectedJavaScriptBeforeContentLoaded={bootScript(boot)}
				hasTVPreferredFocus
				allowSystemKeyEvents
				allowsDefaultMediaControl
				domStorageEnabled
				javaScriptEnabled
				mediaPlaybackRequiresUserAction={false}
				onLoad={() => setLoaded(true)}
				onError={onError}
				onMessage={onMessage}
				onSslError={onSslError}
				onCloseWindow={BackHandler.exitApp}
			/>}
			{player && <View style={[StyleSheet.absoluteFill, covered && styles.hidden]}><MoonfinSubtitles style={StyleSheet.absoluteFill} /></View>}
			{player && !loaded && <Image style={StyleSheet.absoluteFill} source={{uri: 'file:///pkg/assets/image/splash.png'}} />}
		</View>
	);
};

const styles = StyleSheet.create({
	container: {flex: 1, backgroundColor: '#000000'},
	webview: {flex: 1, backgroundColor: '#000000'},
	overVideo: {flex: 1, backgroundColor: 'transparent'},
	hidden: {opacity: 0}
});
