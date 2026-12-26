// The country the set was set up for, from the VIDAA browser's Hisense_GetCountryCode.
// Only a two letter code is passed on; anything else reads as unknown.
export const getCountryCode = async () => {
	try {
		const fn = typeof window !== 'undefined' ? window.Hisense_GetCountryCode : null;
		const code = typeof fn === 'function' ? String(fn() || '').trim() : '';
		return /^[A-Za-z]{2}$/.test(code) ? code.toUpperCase() : null;
	} catch (e) {
		return null;
	}
};
