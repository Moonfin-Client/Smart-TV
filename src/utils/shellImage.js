import {isVega} from '../platform.js';
import {isOnSiloServer} from './siloUrls.js';

// On Fire TV the page sits at file://, and Silo sends no CORS headers, so the WebView keeps a Silo picture from the
// renderer and from any canvas that reads it. The shell fetches it instead and answers a data URL.
// Answers null for an address the page can load itself, otherwise a promise of the data URL, rejected when the shell
// couldn't get the picture.
const waiting = new Map();

export const shellImageSrc = (url) => {
	if (!isVega() || !isOnSiloServer(url)) return null;
	let pending = waiting.get(url);
	if (!pending) {
		pending = import('@moonfin/platform-vega/bridge')
			.then(({requestThroughShell}) => requestThroughShell(url, {binary: true}))
			.then((answer) => {
				if (answer.status >= 200 && answer.status < 300 && answer.body.startsWith('data:')) return answer.body;
				throw new Error(`Image loading failed for ${url}`);
			})
			.finally(() => waiting.delete(url));
		waiting.set(url, pending);
	}
	return pending;
};
