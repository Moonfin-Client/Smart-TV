import {isVega} from '../platform.js';
import {isOnSiloServer} from './siloUrls.js';

// On Fire TV the page sits at file://, and Silo sends no CORS headers, so the WebView keeps a Silo picture from the
// renderer and from any canvas that reads it. The shell fetches it instead and answers a data URL.
// Answers null for an address the page can load itself, otherwise a promise of the data URL, rejected when the shell
// couldn't get the picture.
// A picture is asked for by its address without the #fragment (trickplay tiles share one sheet). The last few stay
// kept, so a sheet being scrubbed, or a logo a canvas reads and the renderer then draws, isn't fetched again.
const KEPT = 4;
// A proxy's or portal's page, or a JSON error, isn't a picture. Art sent untyped comes as application/octet-stream, or
// binary/octet-stream from S3, and is.
const isPicture = (body) => /^data:(image\/|(application|binary)\/octet-stream)/i.test(body);
const waiting = new Map();
const kept = new Map();

const keep = (address, src) => {
	kept.delete(address);
	kept.set(address, src);
	if (kept.size > KEPT) kept.delete(kept.keys().next().value);
};

export const shellImageSrc = (url) => {
	if (!isVega() || !isOnSiloServer(url)) return null;
	const address = url.split('#')[0];
	if (kept.has(address)) {
		const src = kept.get(address);
		keep(address, src);
		return Promise.resolve(src);
	}
	let pending = waiting.get(address);
	if (!pending) {
		pending = import('@moonfin/platform-vega/bridge')
			.then(({requestThroughShell}) => requestThroughShell(address, {binary: true}))
			.then((answer) => {
				if (answer.status >= 200 && answer.status < 300 && isPicture(answer.body)) {
					keep(address, answer.body);
					return answer.body;
				}
				throw new Error(`Image loading failed for ${address}`);
			})
			.finally(() => waiting.delete(address));
		waiting.set(address, pending);
	}
	return pending;
};
