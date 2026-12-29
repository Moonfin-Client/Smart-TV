// What the page can ask of a host's own player, and how it hears back. Every call names
// the session the page gave the stream when it opened it, and the host drops anything
// for a session that's no longer the one it has.
const OPEN_WAIT_MS = 20000;

// askShell settles once the host has the message, or has answered it where the host does that.
export const createHostPlayer = ({askShell, onShellMessage, postToShell}) => ({
	openStream: (session, options) => askShell('PLAYER_OPEN', {session, ...options}, OPEN_WAIT_MS),
	closeStream: (session) => askShell('PLAYER_CLOSE', {session}),
	play: (session) => postToShell('PLAYER_PLAY', {session}),
	pause: (session) => postToShell('PLAYER_PAUSE', {session}),
	seek: (session, seconds) => postToShell('PLAYER_SEEK', {session, seconds}),
	setVolume: (session, volume, muted) => postToShell('PLAYER_SET_VOLUME', {session, volume, muted}),
	selectAudio: (session, index) => postToShell('PLAYER_SELECT_AUDIO', {session, index}),
	selectSubtitle: (session, index) => postToShell('PLAYER_SELECT_SUBTITLE', {session, index}),
	setRect: (session, rect) => postToShell('PLAYER_SET_RECT', {session, ...rect}),
	// Calls back with every event the player pushes, and returns the remover.
	onPlayerEvent: (handler) => onShellMessage('PLAYER_EVENT', handler)
});
