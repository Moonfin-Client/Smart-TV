const REQUIRED_COLOR_KEYS = [
	'background',
	'onBackground',
	'surface',
	'onSurface',
	'surfaceVariant',
	'scrim',
	'accent',
	'onAccent',
	'buttonNormal',
	'buttonFocused',
	'buttonDisabled',
	'buttonActive',
	'onButtonNormal',
	'onButtonFocused',
	'onButtonDisabled',
	'inputBackground',
	'inputFocused',
	'inputBorder',
	'inputBorderFocused',
	'rangeTrack',
	'rangeProgress',
	'rangeThumb',
	'seekbarBuffered',
	'badgeBackground',
	'onBadge',
	'badgeUnplayed',
	'badgeWatched',
	'recordingActive',
	'recordingScheduled'
];

const DEFAULT_SEMANTIC = Object.freeze({
	statusAvailable: '#FF22C55E',
	statusRequested: '#FF9333EA',
	statusPending: '#FFEAB308',
	statusDownloading: '#FF6366F1',
	statusError: '#FFEF4444',
	mediaTypeBadgeMovie: '#FF3B82F6',
	mediaTypeBadgeShow: '#FF8B5CF6'
});

const DEFAULT_BOOK_COLORS = Object.freeze({
	background: '#FF0F182A',
	accent: '#FF32B9E8',
	mutedText: '#FF9EDBFF',
	primaryText: '#FFDCEFFF',
	sectionTitle: '#FFFFE6C3',
	divider: '#223E5F82',
	placeholder: '#FF2C77B7',
	shadow: '#24000000',
	gradientTop: '#FF18263D',
	gradientBottom: '#FF0B1424',
	inactiveChip: '#556388A8'
});

const DEFAULT_BOOK_PLACEHOLDER_PALETTE = Object.freeze([
	'#FF1A5C9A',
	'#FF2E7D32',
	'#FF6A1B9A',
	'#FF00695C',
	'#FFC62828',
	'#FF4527A0',
	'#FF558B2F',
	'#FF283593',
	'#FF4E342E',
	'#FF00838F'
]);

const normalizeHexColor = (value, fieldName) => {
	if (typeof value !== 'string') {
		throw new Error(`Theme field "${fieldName}" must be a hex color string.`);
	}
	const raw = value.trim().replace(/^#/, '');
	if (!/^[0-9a-fA-F]+$/.test(raw)) {
		throw new Error(`Theme field "${fieldName}" must be a valid hex color.`);
	}
	if (raw.length === 3) {
		const expanded = raw.split('').map((part) => part + part).join('');
		return `#FF${expanded.toUpperCase()}`;
	}
	if (raw.length === 6) {
		return `#FF${raw.toUpperCase()}`;
	}
	if (raw.length === 8) {
		return `#${raw.toUpperCase()}`;
	}
	throw new Error(`Theme field "${fieldName}" must be #RGB, #RRGGBB, or #AARRGGBB.`);
};

export const isValidHexColor = (value) => {
	if (typeof value !== 'string') return false;
	const raw = value.trim().replace(/^#/, '');
	if (!/^[0-9a-fA-F]+$/.test(raw)) return false;
	return raw.length === 3 || raw.length === 6 || raw.length === 8;
};

const parseNumber = (value, fieldName, fallback) => {
	if (value === undefined || value === null) return fallback;
	const parsed = Number(value);
	if (!Number.isFinite(parsed)) {
		throw new Error(`Theme field "${fieldName}" must be a number.`);
	}
	return parsed;
};

const parseRadiusValue = (value, fieldName) => {
	if (typeof value === 'number') return value;
	if (typeof value === 'string') {
		const parsed = Number.parseFloat(value.replace(/px$/i, ''));
		if (Number.isFinite(parsed)) return parsed;
	}
	throw new Error(`Theme field "${fieldName}" must be a number or px string.`);
};

const parseBorderRadius = (value, fieldName) => {
	if (typeof value === 'number' || typeof value === 'string') {
		const radius = parseRadiusValue(value, fieldName);
		return {
			topLeft: radius,
			topRight: radius,
			bottomRight: radius,
			bottomLeft: radius
		};
	}
	if (!value || typeof value !== 'object') {
		throw new Error(`Theme field "${fieldName}" must be a radius value.`);
	}
	return {
		topLeft: parseRadiusValue(value.topLeft ?? value.tl ?? 0, `${fieldName}.topLeft`),
		topRight: parseRadiusValue(value.topRight ?? value.tr ?? 0, `${fieldName}.topRight`),
		bottomRight: parseRadiusValue(value.bottomRight ?? value.br ?? 0, `${fieldName}.bottomRight`),
		bottomLeft: parseRadiusValue(value.bottomLeft ?? value.bl ?? 0, `${fieldName}.bottomLeft`)
	};
};

const parseBorderSide = (value, fieldName, allowNull = false) => {
	if (value == null) {
		if (allowNull) return null;
		throw new Error(`Theme field "${fieldName}" is required.`);
	}
	if (typeof value !== 'object') {
		throw new Error(`Theme field "${fieldName}" must be a border object.`);
	}
	return {
		color: normalizeHexColor(value.color, `${fieldName}.color`),
		width: parseNumber(value.width, `${fieldName}.width`, 1)
	};
};

const parseShadow = (value, fieldName) => {
	if (!value || typeof value !== 'object') {
		throw new Error(`Theme field "${fieldName}" must be a shadow object.`);
	}
	return {
		color: normalizeHexColor(value.color, `${fieldName}.color`),
		blurRadius: parseNumber(value.blurRadius, `${fieldName}.blurRadius`, 0),
		spreadRadius: parseNumber(value.spreadRadius, `${fieldName}.spreadRadius`, 0),
		offsetX: parseNumber(value.offsetX, `${fieldName}.offsetX`, 0),
		offsetY: parseNumber(value.offsetY, `${fieldName}.offsetY`, 0)
	};
};

const parseShadowList = (value, fieldName) => {
	if (value == null) return [];
	if (!Array.isArray(value)) {
		throw new Error(`Theme field "${fieldName}" must be a list.`);
	}
	if (value.length > 8) {
		throw new Error(`Theme field "${fieldName}" supports at most 8 shadows.`);
	}
	return value.map((entry, index) => parseShadow(entry, `${fieldName}[${index}]`));
};

const optional = (read, fallback) => {
	try {
		return read();
	} catch (e) {
		return fallback;
	}
};

// A bad entry in an optional group falls back to its default rather than dropping the theme.
const parseColorGroup = (value, defaults) => {
	const source = value && typeof value === 'object' ? value : {};
	const next = {};
	for (const key of Object.keys(defaults)) {
		next[key] = optional(() => normalizeHexColor(source[key] ?? defaults[key], key), defaults[key]);
	}
	return next;
};

const trimmedText = (value) => (typeof value === 'string' && value.trim() ? value.trim() : '');

const NAV_SURFACES = ['solid', 'translucent', 'transparent', 'glass'];
const FOCUS_EFFECTS = ['ring', 'glow'];

// card.focusScale outside 1.0 to 1.15 is left to the app's default (null).
const parseCard = (value) => {
	const card = value && typeof value === 'object' ? value : {};
	const scale = card.focusScale;
	return {
		focusScale: typeof scale === 'number' && scale >= 1 && scale <= 1.15 ? scale : null,
		focusEffect: FOCUS_EFFECTS.includes(card.focusEffect) ? card.focusEffect : 'ring'
	};
};

export const parseThemeSpec = (json) => {
	if (!json || typeof json !== 'object') {
		throw new Error('Theme spec must be an object.');
	}
	const schemaVersion = json.schemaVersion ?? 1;
	if (!Number.isInteger(schemaVersion) || schemaVersion < 1 || schemaVersion > 2) {
		throw new Error('Unsupported theme schemaVersion.');
	}
	const id = typeof json.id === 'string' ? json.id.trim() : '';
	if (!/^[a-z0-9_-]{2,40}$/.test(id)) {
		throw new Error('Theme id must be 2 to 40 lowercase letters, numbers, underscores, or hyphens.');
	}
	const displayName = typeof json.displayName === 'string' ? json.displayName.trim() : '';
	if (!displayName) {
		throw new Error('Theme displayName is required.');
	}
	const colorsSource = json.colors;
	if (!colorsSource || typeof colorsSource !== 'object') {
		throw new Error('Theme colors are required.');
	}
	const colors = {};
	for (const key of REQUIRED_COLOR_KEYS) {
		colors[key] = normalizeHexColor(colorsSource[key], `colors.${key}`);
	}
	const optionalColor = (key, fallback) => (colorsSource[key] != null ? optional(() => normalizeHexColor(colorsSource[key], `colors.${key}`), fallback) : fallback);
	colors.error = optionalColor('error', null);
	colors.card = optionalColor('card', null);
	colors.accentSecondary = optionalColor('accentSecondary', colors.accent);
	const bordersSource = json.borders;
	if (!bordersSource || typeof bordersSource !== 'object') {
		throw new Error('Theme borders are required.');
	}
	// Flags count only when they're exactly true, so "false" reads as false.
	const transparentFlag = json.transparentNavbarSurface === true;
	const navSurface = NAV_SURFACES.includes(json.navSurface) ? json.navSurface : transparentFlag ? 'transparent' : 'solid';
	return {
		schemaVersion,
		id,
		displayName,
		description: trimmedText(json.description),
		author: trimmedText(json.author),
		fontFamily: trimmedText(json.fontFamily) || null,
		bodyFontFamily: trimmedText(json.bodyFontFamily) || null,
		textGlow: optional(() => parseShadowList(json.textGlow, 'textGlow'), []),
		navColorCycle: optional(() => (Array.isArray(json.navColorCycle)
			? json.navColorCycle.map((color, index) => normalizeHexColor(color, `navColorCycle[${index}]`))
			: []), []),
		// The version 1 copy of a transparent or glass nav sets this flag, so the version 2 file draws the same.
		transparentNavbarSurface: transparentFlag || navSurface === 'transparent' || navSurface === 'glass',
		navSurface,
		isPixel: json.isPixel === true,
		isGlass: json.isGlass === true,
		accentTitles: json.accentTitles === true,
		edgeGlow: json.edgeGlow === true,
		outlinePanels: json.outlinePanels === true,
		card: parseCard(json.card),
		layout: json.layout && typeof json.layout === 'object' && !Array.isArray(json.layout) ? json.layout : null,
		// Its screen layout trees as written. screenLayout.js reads and checks them where they draw.
		screens: json.screens && typeof json.screens === 'object' && !Array.isArray(json.screens) ? json.screens : null,
		colors,
		borders: {
			cardBorder: parseBorderSide(bordersSource.cardBorder, 'borders.cardBorder'),
			chipBorder: parseBorderSide(bordersSource.chipBorder, 'borders.chipBorder'),
			focusBorder: parseBorderSide(bordersSource.focusBorder, 'borders.focusBorder'),
			cardRadius: parseBorderRadius(bordersSource.cardRadius, 'borders.cardRadius'),
			chipRadius: parseBorderRadius(bordersSource.chipRadius, 'borders.chipRadius'),
			chipBackground: normalizeHexColor(bordersSource.chipBackground, 'borders.chipBackground'),
			focusGlow: optional(() => parseShadowList(bordersSource.focusGlow, 'borders.focusGlow'), []),
			navBorder: optional(() => parseBorderSide(bordersSource.navBorder, 'borders.navBorder', true), null)
		},
		semantic: parseColorGroup(json.semantic, DEFAULT_SEMANTIC),
		book: {
			// Without a book group the book screens take the theme's own colors, as Core's do.
			...parseColorGroup(json.book, json.book ? DEFAULT_BOOK_COLORS : {...DEFAULT_BOOK_COLORS, background: colors.background, accent: colors.accent, primaryText: colors.onSurface}),
			placeholderPalette: optional(() => (Array.isArray(json.book?.placeholderPalette)
				? json.book.placeholderPalette.map((color, index) => normalizeHexColor(color, `book.placeholderPalette[${index}]`))
				: typeof json.book?.placeholderPalette === 'string'
					? [normalizeHexColor(json.book.placeholderPalette, 'book.placeholderPalette')]
					: DEFAULT_BOOK_PLACEHOLDER_PALETTE.slice()), DEFAULT_BOOK_PLACEHOLDER_PALETTE.slice())
		}
	};
};
export const toRgbTriplet = (hex) => {
	const normalized = normalizeHexColor(hex, 'color');
	const value = normalized.slice(1);
	const red = Number.parseInt(value.slice(2, 4), 16);
	const green = Number.parseInt(value.slice(4, 6), 16);
	const blue = Number.parseInt(value.slice(6, 8), 16);
	return `${red}, ${green}, ${blue}`;
};

// Text on a color goes dark or light by how bright the color is. The crossover
// sits where black and white read equally well against it.
const INK_CROSSOVER = 0.179;

// The least contrast a button label needs against its fill. Button text is large
// and bold, so it gets by on 3 rather than the 4.5 body text needs.
export const MIN_BUTTON_CONTRAST = 3;

export const relativeLuminance = (hex) => {
	const channels = toRgbTriplet(hex).split(', ').map(Number);
	const linear = channels.map((value) => {
		const part = value / 255;
		return part <= 0.03928 ? part / 12.92 : Math.pow((part + 0.055) / 1.055, 2.4);
	});
	return (0.2126 * linear[0]) + (0.7152 * linear[1]) + (0.0722 * linear[2]);
};

// The rgb triplet for text on top of hex, dark on a bright background and light on a dim one.
export const inkOn = (hex) => (relativeLuminance(hex) > INK_CROSSOVER ? '0, 0, 0' : '255, 255, 255');

// On the usual 1 to 21 scale.
export const contrastRatio = (hex, other) => {
	const first = relativeLuminance(hex);
	const second = relativeLuminance(other);
	return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
};
