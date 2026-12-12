import {parseThemeSpec} from './themeSpec';

// The built-ins' book colors, buttonActive, buttonDisabled, onButtonDisabled, seekbarBuffered and
// media type badges hold what the screens drew before they read those tokens, so the built-ins
// still look the way they did.

const moonfinTheme = parseThemeSpec({
	schemaVersion: 1,
	id: 'moonfin',
	displayName: 'Moonfin',
	book: {background: '#FF101010', accent: '#FF00A4DC', primaryText: '#FFFFFFFF'},
	colors: {
		background: '#FF101010',
		onBackground: '#FFFFFFFF',
		surface: '#FF1A1A1A',
		onSurface: '#FFFFFFFF',
		surfaceVariant: '#FF252525',
		scrim: '#CC000000',
		accent: '#FF00A4DC',
		onAccent: '#FFFFFFFF',
		buttonNormal: '#FF2A2A2A',
		buttonFocused: '#FFFFFFFF',
		buttonDisabled: '#12FFFFFF',
		buttonActive: '#FF00A4DC',
		onButtonNormal: '#FFFFFFFF',
		onButtonFocused: '#FF00A4DC',
		onButtonDisabled: '#B3FFFFFF',
		inputBackground: '#FF2A2A2A',
		inputFocused: '#FF3A3A3A',
		inputBorder: '#FF404040',
		inputBorderFocused: '#FF00A4DC',
		rangeTrack: '#FF404040',
		rangeProgress: '#FF00A4DC',
		rangeThumb: '#FF00A4DC',
		seekbarBuffered: '#CC404040',
		badgeBackground: '#FF00A4DC',
		onBadge: '#FFFFFFFF',
		badgeUnplayed: '#FF00A4DC',
		badgeWatched: '#FF4CAF50',
		recordingActive: '#FFF44336',
		recordingScheduled: '#FFFF9800',
		accentSecondary: '#FF00F0FF'
	},
	borders: {
		cardBorder: {color: '#00000000', width: 1},
		chipBorder: {color: '#558EC8F0', width: 1},
		focusBorder: {color: '#FF00A4DC', width: 2},
		cardRadius: 8,
		chipRadius: 999,
		chipBackground: '#1F8EC8F0',
		focusGlow: []
	}
});

// Neon Pulse's look comes only from fields a community theme can set too. This app doesn't draw
// outlinePanels yet.
const neonPulseTheme = parseThemeSpec({
	schemaVersion: 2,
	id: 'neon_pulse',
	displayName: 'Neon Pulse',
	book: {background: '#FF0B0420', accent: '#FFFF2E92', primaryText: '#FF00E5FF'},
	fontFamily: 'NeonPulseDisplay',
	bodyFontFamily: 'NeonPulseBody',
	textGlow: [{color: '#6600E5FF', blurRadius: 8, spreadRadius: 0, offsetX: 0, offsetY: 0}],
	navColorCycle: ['#FFFF2E92', '#FF00E5FF'],
	transparentNavbarSurface: true,
	accentTitles: true,
	edgeGlow: true,
	outlinePanels: true,
	colors: {
		accentSecondary: '#FF00E5FF',
		background: '#FF0B0420',
		onBackground: '#FF00E5FF',
		surface: '#CC1E0A3F',
		onSurface: '#FF00E5FF',
		surfaceVariant: '#CC1E0A3F',
		scrim: '#CC0B0420',
		accent: '#FFFF2E92',
		onAccent: '#FFFFFFFF',
		buttonNormal: '#00000000',
		buttonFocused: '#FF00E5FF',
		buttonDisabled: '#1200E5FF',
		buttonActive: '#FFFF2E92',
		onButtonNormal: '#FFFF2E92',
		onButtonFocused: '#FFFFFFFF',
		onButtonDisabled: '#B300E5FF',
		inputBackground: '#331E0A3F',
		inputFocused: '#441E0A3F',
		inputBorder: '#66FF2E92',
		inputBorderFocused: '#FFFF2E92',
		rangeTrack: '#66201840',
		rangeProgress: '#FFFF2E92',
		rangeThumb: '#FFFF2E92',
		seekbarBuffered: '#CC201840',
		badgeBackground: '#FFFF2E92',
		onBadge: '#FFFFFFFF',
		badgeUnplayed: '#FFFF2E92',
		badgeWatched: '#FFFF2E92',
		recordingActive: '#FFFF2E92',
		recordingScheduled: '#FF00E5FF',
		error: '#FFFF003C'
	},
	borders: {
		cardBorder: {color: '#66FF2E92', width: 1},
		chipBorder: {color: '#CCFF2E92', width: 1.2},
		focusBorder: {color: '#FFFF2E92', width: 1.4},
		cardRadius: 10,
		chipRadius: 8,
		chipBackground: '#00000000',
		focusGlow: [
			{color: '#99FF2E92', blurRadius: 8, spreadRadius: 0.5, offsetX: 0, offsetY: 0},
			{color: '#6600E5FF', blurRadius: 5, spreadRadius: 0, offsetX: 0, offsetY: 0}
		],
		navBorder: {color: '#CCFF2E92', width: 1}
	}
});

const glassTheme = parseThemeSpec({
	schemaVersion: 1,
	id: 'glass',
	displayName: 'Glass',
	book: {background: '#CC07090F', accent: '#FF0A84FF', primaryText: '#FFFFFFFF'},
	isGlass: true,
	card: {focusEffect: 'glow'},
	transparentNavbarSurface: true,
	semantic: {
		statusAvailable: '#FF30D158',
		statusRequested: '#FFBF5AF2',
		statusPending: '#FFFFD60A',
		statusDownloading: '#FF0A84FF',
		statusError: '#FFFF453A',
		mediaTypeBadgeMovie: '#FF3B82F6',
		mediaTypeBadgeShow: '#FF8B5CF6'
	},
	colors: {
		background: '#CC07090F',
		onBackground: '#FFFFFFFF',
		surface: '#D90E1117',
		onSurface: '#FFFFFFFF',
		surfaceVariant: '#29FFFFFF',
		scrim: '#99060810',
		accent: '#FF0A84FF',
		onAccent: '#FFFFFFFF',
		buttonNormal: '#1FFFFFFF',
		buttonFocused: '#F2FFFFFF',
		buttonDisabled: '#12FFFFFF',
		buttonActive: '#FF0A84FF',
		onButtonNormal: '#FFFFFFFF',
		onButtonFocused: '#FF0A0A12',
		onButtonDisabled: '#B3FFFFFF',
		inputBackground: '#1FFFFFFF',
		inputFocused: '#33FFFFFF',
		inputBorder: '#33FFFFFF',
		inputBorderFocused: '#FF0A84FF',
		rangeTrack: '#33FFFFFF',
		rangeProgress: '#FF0A84FF',
		rangeThumb: '#FFFFFFFF',
		seekbarBuffered: '#CCFFFFFF',
		badgeBackground: '#CC0A84FF',
		onBadge: '#FFFFFFFF',
		badgeUnplayed: '#FF0A84FF',
		badgeWatched: '#FF30D158',
		recordingActive: '#FFFF453A',
		recordingScheduled: '#FFFF9F0A'
	},
	borders: {
		cardBorder: {color: '#29FFFFFF', width: 1},
		chipBorder: {color: '#3DFFFFFF', width: 1},
		focusBorder: {color: '#FFFFFFFF', width: 2},
		navBorder: {color: '#1FFFFFFF', width: 1},
		cardRadius: 14,
		chipRadius: 999,
		chipBackground: '#1FFFFFFF',
		focusGlow: [
			{color: '#40FFFFFF', blurRadius: 12, spreadRadius: 0, offsetX: 0, offsetY: 0},
			{color: '#330A84FF', blurRadius: 22, spreadRadius: 1, offsetX: 0, offsetY: 0}
		]
	}
});

// Colors come from the "Sweetie 16" pixel-art palette.
const eightbitHeroTheme = parseThemeSpec({
	schemaVersion: 1,
	id: '8bit_hero',
	displayName: '8-bit Hero',
	book: {background: '#FF1A1C2C', accent: '#FFEF7D57', primaryText: '#FFF4F4F4'},
	fontFamily: 'EightBitHero',
	isPixel: true,
	card: {focusEffect: 'glow'},
	navColorCycle: ['#FFEF7D57', '#FFFFCD75', '#FFA7F070', '#FF41A6F6'],
	semantic: {
		statusAvailable: '#FF38B764',
		statusRequested: '#FF5D275D',
		statusPending: '#FFFFCD75',
		statusDownloading: '#FF41A6F6',
		statusError: '#FFB13E53',
		mediaTypeBadgeMovie: '#FF3B82F6',
		mediaTypeBadgeShow: '#FF8B5CF6'
	},
	colors: {
		background: '#FF1A1C2C',
		onBackground: '#FFF4F4F4',
		surface: '#FF333C57',
		onSurface: '#FFF4F4F4',
		surfaceVariant: '#FF566C86',
		scrim: '#CC1A1C2C',
		accent: '#FFEF7D57',
		onAccent: '#FF1A1C2C',
		buttonNormal: '#FF29366F',
		buttonFocused: '#FFFFCD75',
		buttonDisabled: '#12F4F4F4',
		buttonActive: '#FFEF7D57',
		onButtonNormal: '#FFF4F4F4',
		onButtonFocused: '#FF1A1C2C',
		onButtonDisabled: '#B3F4F4F4',
		inputBackground: '#FF333C57',
		inputFocused: '#FF3B5DC9',
		inputBorder: '#FF566C86',
		inputBorderFocused: '#FFFFCD75',
		rangeTrack: '#FF333C57',
		rangeProgress: '#FFA7F070',
		rangeThumb: '#FFFFCD75',
		seekbarBuffered: '#CC333C57',
		badgeBackground: '#FFB13E53',
		onBadge: '#FFF4F4F4',
		badgeUnplayed: '#FF41A6F6',
		badgeWatched: '#FF38B764',
		recordingActive: '#FFB13E53',
		recordingScheduled: '#FFFFCD75'
	},
	borders: {
		cardBorder: {color: '#FF566C86', width: 2},
		chipBorder: {color: '#FFF4F4F4', width: 2},
		focusBorder: {color: '#FFFFCD75', width: 3},
		cardRadius: 0,
		chipRadius: 0,
		chipBackground: '#FF29366F',
		navBorder: {color: '#FF566C86', width: 2},
		focusGlow: [
			{color: '#99FFCD75', blurRadius: 0, spreadRadius: 0, offsetX: 4, offsetY: 4}
		]
	}
});

const builtInThemes = Object.freeze({
	moonfin: moonfinTheme,
	neon_pulse: neonPulseTheme,
	glass: glassTheme,
	'8bit_hero': eightbitHeroTheme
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