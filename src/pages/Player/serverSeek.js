// Seeks a stream can't make itself go back to the server, which reopens the stream there. Seeks asked for while one
// is being served only move its target, and the latest one is served next.
export const createServerSeek = (serve) => {
	let target = null;
	let running = false;
	let idle = [];
	const seek = async (ticks) => {
		target = ticks;
		if (running) return;
		running = true;
		try {
			while (target != null) {
				const next = target;
				target = null;
				await serve(next);
			}
		} finally {
			running = false;
			for (const done of idle) done();
			idle = [];
		}
	};
	// Drop a queued target and wait until the request already sent has settled.
	seek.cancelPending = () => {
		target = null;
		return running ? new Promise((resolve) => idle.push(resolve)) : null;
	};
	return seek;
};
