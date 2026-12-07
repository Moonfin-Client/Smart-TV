// Makes a request for the page when the WebView would keep the answer from it. A Plex server only lets app.plex.tv
// read its answers, and the page sits at file://.
import type {HttpAnswer, HttpRequest} from './bridge';

export const httpRequest = async ({id, url, method, headers, body, timeoutMs}: HttpRequest): Promise<HttpAnswer> => {
	if (!/^https?:\/\//i.test(url)) return {id, status: 0, body: ''};
	const abort = new AbortController();
	const timer = setTimeout(() => abort.abort(), timeoutMs);
	try {
		const response = await fetch(url, {method, headers, body: body ?? undefined, signal: abort.signal});
		// Names in lower case, as the page looks them up (Silo's ETag for a change made with If-Match).
		const answerHeaders: Record<string, string> = {};
		response.headers.forEach((value, name) => {
			answerHeaders[name.toLowerCase()] = value;
		});
		return {id, status: response.status, headers: answerHeaders, body: await response.text()};
	} catch (e) {
		return {id, status: 0, body: ''};
	} finally {
		clearTimeout(timer);
	}
};
