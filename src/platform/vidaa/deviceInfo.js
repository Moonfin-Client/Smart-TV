// The VIDAA browser's user agent names the OS version as "VIDAA/<version>", and
// its user scripts add Hisense_* calls that read the set's own details.
const vidaaVersion = (userAgent = '') => {
	const match = /VIDAA\/([\d.]+)/i.exec(userAgent);
	return match ? match[1] : '';
};

const hisense = (name) => {
	try {
		const fn = typeof window !== 'undefined' ? window[name] : null;
		const value = typeof fn === 'function' ? fn() : null;
		return value && value !== 'unknown' ? String(value) : '';
	} catch (e) {
		return '';
	}
};

let cached = null;

export const getDeviceInfo = async () => {
	if (cached) return cached;
	const version = vidaaVersion(navigator.userAgent);
	cached = {
		platform: 'Hisense VIDAA',
		appVersion: process.env.REACT_APP_VERSION || '0.0.0',
		userAgent: navigator.userAgent || 'Unknown',
		screenSize: `${window.screen.width}x${window.screen.height}`,
		tvVersion: hisense('Hisense_GetFirmWareVersion') || (version ? `VIDAA ${version}` : 'VIDAA'),
		modelName: hisense('Hisense_GetModelName') || 'Hisense VIDAA',
		ipAddress: null
	};
	return cached;
};
