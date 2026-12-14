// The TV's own volume, through the Hisense_* calls the VIDAA browser's user
// scripts put on the window. They read and write the set's soundVolume and
// soundMute settings.

const call = (name, ...args) => {
	const fn = typeof window !== 'undefined' ? window[name] : null;
	if (typeof fn !== 'function') throw new Error(`${name} unavailable`);
	return fn(...args);
};

// The level from 0 to 100 and whether the set is muted, or null where there's no volume to read.
export const getVolumeState = async () => {
	try {
		const volume = Number(call('Hisense_GetVolume'));
		if (!Number.isFinite(volume)) return null;
		const muted = call('Hisense_GetMute');
		return {volume, muted: muted === true || muted === 1 || muted === '1' || muted === 'true'};
	} catch (e) {
		return null;
	}
};

export const setVolume = async (level) => {
	try {
		call('Hisense_SetVolume', Math.max(0, Math.min(100, Math.round(level))));
		return true;
	} catch (e) {
		return false;
	}
};

// The browser offers no call to mute, so the remote's own mute key is the way.
export const setMuted = async () => false;
