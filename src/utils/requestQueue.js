// Caps how many requests are in flight at once. A cold home load can put 40 or more
// requests on the wire in one tick, and a media server backed by SQLite answers that
// burst by locking up and timing out.
import {untrack} from 'solid-js';
import {current} from '../app/router';

// Sits under the six connections per host a TV browser opens anyway, which leaves room
// for image loads.
const DEFAULT_MAX_CONCURRENT = 4;

// screenOf names the screen asking. The screen on top when a slot frees goes first, so a page
// opened during Home's cold load doesn't wait behind it, and Back hands the lead back to Home.
export const createRequestQueue = (maxConcurrent = DEFAULT_MAX_CONCURRENT, screenOf = () => 0) => {
	const limit = Math.max(1, maxConcurrent);
	const waiting = [];
	const running = {};
	let active = 0;

	// The top screen may take one slot past the limit while other screens hold the rest.
	const next = () => {
		const screen = screenOf();
		const at = waiting.findIndex((w) => w.screen === screen);
		if (at >= 0) return (running[screen] || 0) < limit && active <= limit ? at : -1;
		return waiting.length && active < limit ? 0 : -1;
	};

	const pump = () => {
		let at;
		while ((at = next()) >= 0) start(waiting.splice(at, 1)[0]);
	};

	const start = ({task, resolve, reject, screen}) => {
		active++;
		running[screen] = (running[screen] || 0) + 1;
		// A task that throws before returning a promise still has to release its slot.
		let started;
		try {
			started = Promise.resolve(task());
		} catch (err) {
			started = Promise.reject(err);
		}
		started.then(resolve, reject).finally(() => {
			active--;
			if (!--running[screen]) delete running[screen];
			pump();
		});
	};

	return {
		run: (task) => new Promise((resolve, reject) => {
			waiting.push({task, resolve, reject, screen: screenOf()});
			pump();
		}),
		inFlight: () => active,
		pending: () => waiting.length
	};
};

// One queue for everything aimed at the media server, since the item endpoints and the
// plugin's endpoints land on the same box. Keep long-lived connections out of it, because
// one would hold its slot and starve everything waiting behind it. The page is read untracked,
// so an effect that asks the server doesn't run again on every page change.
export const mediaServerQueue = createRequestQueue(DEFAULT_MAX_CONCURRENT, () => (untrack(current) || {}).key || 0);
