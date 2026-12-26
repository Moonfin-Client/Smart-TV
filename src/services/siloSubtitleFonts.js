// The fonts attached to a file, which Silo hands out as one JSON bundle per embedded ASS track
// (GET /api/v2/stream/{session}/subtitles/{track}/fonts). The ASS worker takes fonts by address, so each
// font gets a blob URL, which whoever asked for them gives back with releaseFontUrls.

import {corsFreeFetch} from './secureFetch';

// A bundle can hold 32 MB of fonts, but the subtitles don't show until it's here or given up on.
const FONTS_TIMEOUT_MS = 15000;

const base64ToBytes = (base64) => {
	const binary = atob(base64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return bytes;
};

export const releaseFontUrls = (urls) => urls.forEach((url) => URL.revokeObjectURL(url));

const readBundle = async (bundleUrl) => {
	const response = await corsFreeFetch(bundleUrl, {}, FONTS_TIMEOUT_MS);
	if (!response.ok) throw new Error(`Failed to fetch subtitle fonts: ${response.status}`);
	return response.json();
};

/** Blob URLs of the bundle's fonts, or an empty list when they can't be read, which leaves the fallback font. */
export const loadSiloFontUrls = async (bundleUrl) => {
	const urls = [];
	let timer = null;
	try {
		// The fetch's own timeout ends with the response headers, so this one covers the body as well.
		const timeout = new Promise((_, reject) => {
			timer = setTimeout(() => reject(new Error('Timed out reading subtitle fonts')), FONTS_TIMEOUT_MS);
		});
		const bundle = await Promise.race([readBundle(bundleUrl), timeout]);
		(bundle?.items || []).forEach((font) => {
			urls.push(URL.createObjectURL(new Blob([base64ToBytes(font.data)])));
		});
		return urls;
	} catch (err) {
		console.warn('[SiloFonts] Using the fallback font:', err);
		releaseFontUrls(urls);
		return [];
	} finally {
		clearTimeout(timer);
	}
};
