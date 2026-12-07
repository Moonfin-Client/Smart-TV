import {hex2} from '../ui/themeColor.js';

// How far chrome colors move toward true black, and how much artwork gains in saturation and
// contrast to make up for the darker surround.
const OLED_TUNING = {
	subtle: {crush: 0.8, saturate: 1.1, contrast: 1.03},
	vivid: {crush: 1.0, saturate: 1.25, contrast: 1.08}
};

// The chrome that's pushed toward black. Text and accents keep their color so the darker background
// stays readable.
const CRUSHED_COLORS = ['surfaceVariant', 'card', 'inputBackground', 'inputFocused', 'buttonNormal', 'buttonDisabled'];

// Hairlines that read fine over a dark grey vanish over pure black, so input borders are lifted
// toward this grey instead.
const LIFTED_BORDER = [0xff, 0x6a, 0x6a, 0x6a];

// Theme colors are #AARRGGBB, with plain #RRGGBB accepted too. Gives the four channels, alpha first.
const channelsOf = (value) => {
	if (typeof value !== 'string') return null;
	const match = value.trim().match(/^#([0-9a-f]{6}|[0-9a-f]{8})$/i);
	if (!match) return null;
	const digits = match[1].length === 6 ? `ff${match[1]}` : match[1];
	return [0, 2, 4, 6].map((offset) => parseInt(digits.slice(offset, offset + 2), 16));
};
const toHex = (channels) => `#${channels.map(hex2).join('')}`.toUpperCase();

const lerpThemeColor = (value, target, t) => {
	const from = channelsOf(value);
	return from ? toHex(from.map((channel, i) => channel + (target[i] - channel) * t)) : value;
};

// Mixes a color with opaque black the way the two would blend on screen. A plain lerp fades a
// translucent white toward an opaque grey, which reads lighter over a dark backdrop. Opaque colors
// come out the same either way.
const towardBlack = (value, t) => {
	const from = channelsOf(value);
	if (!from) return value;
	const [a, ...rgb] = from;
	const alpha = a + (255 - a) * t;
	if (alpha === 0) return value;
	const keep = (a * (1 - t)) / alpha;
	return toHex([alpha, ...rgb.map((channel) => channel * keep)]);
};

export const applyOledMode = (theme, mode) => {
	const tuning = OLED_TUNING[mode];
	if (!tuning || !theme?.colors) return theme;
	// Glass panes over the drifting backdrop keep their surface and take half the crush, or the
	// effect is gone. The background takes all of it, since switching those pixels off is the point.
	const crush = theme.isGlass ? tuning.crush * 0.5 : tuning.crush;
	const colors = {...theme.colors};
	const darken = (name, t) => {
		if (colors[name] !== undefined) colors[name] = towardBlack(colors[name], t);
	};
	darken('background', tuning.crush);
	if (!theme.isGlass) darken('surface', crush);
	for (const name of CRUSHED_COLORS) darken(name, crush);
	if (colors.inputBorder !== undefined) colors.inputBorder = lerpThemeColor(colors.inputBorder, LIFTED_BORDER, crush * 0.5);
	return {...theme, colors};
};
