// A date the server sent, or null when there isn't one. Jellyfin and Emby send .NET's minimum
// date (year 1) for a date they don't have, so that counts as missing too. It's checked before
// any conversion, since local time west of UTC would put it in year 0.
export const parseServerDate = (value) => {
	if (!value || (typeof value !== 'string' && !(value instanceof Date))) return null;
	const date = new Date(value);
	if (Number.isNaN(date.getTime()) || date.getUTCFullYear() <= 1) return null;
	return date;
};

// When something airs. Sonarr gives an instant, and TMDB a bare day like 2026-01-20, which is that day
// here. JavaScript reads a bare day as midnight UTC, the day before for anyone west of it.
export const parseAirDate = (value) => {
	const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
	const date = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
};
