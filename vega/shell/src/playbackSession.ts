// The stop report for whatever is playing. The page can't send it itself: a file:// page isn't allowed
// to send a server JSON as it goes away. So it hands the stop to the shell, and keeps the shell up to
// date on every progress tick for when its scripts are frozen before it gets to that.
import type {PlaybackSession} from './bridge';

// How long the page gets to send its own stop first. That one has the right position, and it comes after
// the page's last progress report, which would start the session again on the server.
const PAGE_HAS_MS = 500;

let current: PlaybackSession | null = null;

export const setPlaybackSession = (session: PlaybackSession | null) => {
	current = session;
};

export const sendStopReport = async (session = current) => {
	if (!session) return;
	current = null;
	try {
		await fetch(session.stopUrl, {method: 'POST', headers: session.headers, body: session.body});
	} catch (e) {
		console.warn('[moonfin] stop report failed', e);
	}
};

export const stopInBackground = () => {
	setTimeout(() => sendStopReport(), PAGE_HAS_MS);
};
