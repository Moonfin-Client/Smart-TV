import {parseThemeSpec} from './themeSpec.js';
import builtInJson from './builtinThemes.js';

// The built-ins are pinned copies of the Themes repo's, in ./builtin.
const builtInThemes = Object.freeze({
	moonfin: parseThemeSpec(builtInJson.moonfin),
	neon_pulse: parseThemeSpec(builtInJson.neon_pulse),
	glass: parseThemeSpec(builtInJson.glass),
	'8bit_hero': parseThemeSpec(builtInJson['8bit_hero'])
});

const builtInThemeIds = new Set(Object.keys(builtInThemes));
let customThemes = {};
// Themes saved from the Theme Store. They're kept apart from customThemes so a
// server sync (replaceCustomThemes) never clears them.
let storeThemes = {};

export const isBuiltInThemeId = (id) => builtInThemeIds.has(id);

// The Focus Color a built-in pick writes, the picker's and sync's named colors: moonfinCyan,
// neonPulseMagenta, white and eightBitGold.
const BUILT_IN_FOCUS_COLORS = {moonfin: '#00a4dc', neon_pulse: '#ff2e92', glass: '#ffffff', '8bit_hero': '#ffcd75'};
export const builtInFocusColor = (id) => BUILT_IN_FOCUS_COLORS[id];

export const getAvailableThemes = () => ({
	...builtInThemes,
	...storeThemes,
	...customThemes
});

export const getAvailableThemeList = () => {
	const builtIns = Object.values(builtInThemes);
	const merged = {...storeThemes, ...customThemes};
	const customs = Object.values(merged).sort((left, right) => left.displayName.localeCompare(right.displayName));
	return [...builtIns, ...customs];
};

// The theme Preview draws until it ends. It's held in memory only and isn't listed.
let previewTheme = null;
export const setPreviewTheme = (spec) => {
	previewTheme = spec || null;
};
export const getPreviewTheme = () => previewTheme;

export const resolveThemeById = (id) => (previewTheme && previewTheme.id === id ? previewTheme : getAvailableThemes()[id]) || builtInThemes.moonfin;

export const replaceCustomThemes = (specs) => {
	const next = {};
	for (const spec of specs) {
		if (!spec || !spec.id || isBuiltInThemeId(spec.id)) continue;
		next[spec.id] = spec;
	}
	customThemes = next;
	return getAvailableThemes();
};

export const registerStoreTheme = (spec) => {
	if (!spec || !spec.id || isBuiltInThemeId(spec.id)) {
		throw new Error(`Cannot register store theme with reserved id "${spec?.id || ''}".`);
	}
	storeThemes = {...storeThemes, [spec.id]: spec};
	return storeThemes[spec.id];
};

export const isStoreThemeId = (id) => !!storeThemes[id];

export const removeStoreTheme = (id) => {
	if (!storeThemes[id]) return;
	const next = {...storeThemes};
	delete next[id];
	storeThemes = next;
};