// Makes a request for the page when the WebView would keep the answer from it. A Plex server only lets app.plex.tv
// read its answers, and the page sits at file://.
import type {HttpAnswer, HttpRequest} from './bridge';

const MAX_BINARY_BYTES = 16 * 1024 * 1024;

// The shell's typings have no btoa, and the engine may not either.
const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const toBase64 = (bytes: Uint8Array): string => {
	let out = '';
	for (let i = 0; i < bytes.length; i += 3) {
		const n = bytes[i] * 65536 + (bytes[i + 1] ?? 0) * 256 + (bytes[i + 2] ?? 0);
		out += BASE64[Math.floor(n / 262144)] + BASE64[Math.floor(n / 4096) % 64];
		out += i + 1 < bytes.length ? BASE64[Math.floor(n / 64) % 64] : '=';
		out += i + 2 < bytes.length ? BASE64[n % 64] : '=';
	}
	return out;
};

type FetchResponse = Awaited<ReturnType<typeof fetch>>;

const readBase64 = async (response: FetchResponse): Promise<string | null> => {
	const announced = Number(response.headers.get('content-length'));
	if (Number.isFinite(announced) && announced > MAX_BINARY_BYTES) return null;
	if (typeof response.blob === 'function' && typeof FileReader !== 'undefined') {
		const blob = await response.blob();
		if (blob.size > MAX_BINARY_BYTES) return null;
		if (!blob.size) return '';
		return new Promise<string>((resolve, reject) => {
			const reader = new FileReader();
			reader.onloadend = () => {
				const result = typeof reader.result === 'string' ? reader.result : '';
				const comma = result.indexOf(',');
				resolve(comma >= 0 ? result.slice(comma + 1) : '');
			};
			reader.onerror = () => reject(reader.error || new Error('Failed to read response'));
			reader.readAsDataURL(blob);
		});
	}
	const bytes = new Uint8Array(await response.arrayBuffer());
	if (bytes.length > MAX_BINARY_BYTES) return null;
	return toBase64(bytes);
};

export const httpRequest = async ({id, url, method, headers, body, timeoutMs, binary}: HttpRequest): Promise<HttpAnswer> => {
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
		if (binary) {
			const encoded = await readBase64(response);
			if (encoded === null) {
				abort.abort();
				return {id, status: 0, body: ''};
			}
			return {id, status: response.status, headers: answerHeaders, body: encoded};
		}
		return {id, status: response.status, headers: answerHeaders, body: await response.text()};
	} catch (e) {
		return {id, status: 0, body: ''};
	} finally {
		clearTimeout(timer);
	}
};
