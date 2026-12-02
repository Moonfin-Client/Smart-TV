// Makes a request for the page when the WebView would keep the answer from it. A Plex server only lets app.plex.tv
// read its answers, and the page sits at file://.
import type {HttpAnswer, HttpRequest} from './bridge';

// Past this a picture isn't worth the memory it takes to hand over.
const MAX_PICTURE_BYTES = 16 * 1024 * 1024;

// A picture goes back as a data URL, typed by the server's Content-Type since a blob can come back untyped.
const toDataUrl = async (response: Awaited<ReturnType<typeof fetch>>): Promise<string> => {
	const type = (response.headers.get('content-type') || 'application/octet-stream').split(';')[0].trim();
	if (Number(response.headers.get('content-length')) > MAX_PICTURE_BYTES) throw new Error('Picture too large');
	const blob = await response.blob();
	if (blob.size > MAX_PICTURE_BYTES) throw new Error('Picture too large');
	const dataUrl = await new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});
	return `data:${type};base64,${dataUrl.slice(dataUrl.indexOf(',') + 1)}`;
};

export const httpRequest = async ({id, url, method, headers, body, timeoutMs, binary}: HttpRequest): Promise<HttpAnswer> => {
	if (!/^https?:\/\//i.test(url)) return {id, status: 0, body: ''};
	const abort = new AbortController();
	const timer = setTimeout(() => abort.abort(), timeoutMs);
	try {
		const response = await fetch(url, {method, headers, body: body ?? undefined, signal: abort.signal});
		return {id, status: response.status, body: binary ? await toDataUrl(response) : await response.text()};
	} catch (e) {
		// A body left unread stops downloading.
		abort.abort();
		return {id, status: 0, body: ''};
	} finally {
		clearTimeout(timer);
	}
};
