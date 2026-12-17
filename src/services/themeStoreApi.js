import {fetchWithTimeout} from '../utils/fetchTimeout';

const BASE_URL = 'https://raw.githubusercontent.com/Moonfin-Client/Themes/main/';

const headers = {
	'Accept': 'application/json',
	'User-Agent': 'Moonfin-Client'
};

const fetchJson = async (path) => {
	const response = await fetchWithTimeout(`${BASE_URL}${path}`, {headers}, 30000);
	if (!response.ok) {
		const error = new Error(`HTTP ${response.status}`);
		error.status = response.status;
		throw error;
	}
	return JSON.parse(await response.text());
};

const SWATCH_KEYS = ['background', 'surface', 'accent', 'focus'];
const swatchOf = (swatch) => (swatch && SWATCH_KEYS.every((key) => typeof swatch[key] === 'string') ? swatch : null);

// A catalog file is a theme in the catalog's own folders, so a stray path can't point anywhere else.
const CATALOG_FILE = /^(themes|v1)\/[a-z0-9_-]+\.theme\.json$/;

// The Theme Store catalog as a list of {id, displayName, description, author, file, swatch}. It reads
// index-v2.json, which points at the real files and carries each theme's swatch, and falls back to
// the version 1 index.json while a catalog without it is still live.
export const fetchThemeStoreCatalog = async () => {
	const data = await fetchJson('index-v2.json').catch((e) => (e.status === 404 ? fetchJson('index.json') : Promise.reject(e)));
	const themes = Array.isArray(data?.themes) ? data.themes : [];
	return themes
		.filter((t) => t && typeof t.id === 'string' && t.id && typeof t.file === 'string' && CATALOG_FILE.test(t.file))
		.map((t) => ({
			id: t.id,
			displayName: typeof t.displayName === 'string' && t.displayName ? t.displayName : t.id,
			description: typeof t.description === 'string' ? t.description : '',
			author: typeof t.author === 'string' ? t.author : '',
			file: t.file,
			swatch: swatchOf(t.swatch)
		}));
};

// One theme's JSON by its catalog file path, unchecked. The caller validates it with parseExternalTheme.
export const fetchThemeJson = fetchJson;

// The catalog theme with this id, unchecked, or null when the catalog has none.
export const fetchCatalogTheme = async (id) => {
	const entry = (await fetchThemeStoreCatalog()).find((t) => t.id === id);
	return entry ? fetchThemeJson(entry.file) : null;
};
