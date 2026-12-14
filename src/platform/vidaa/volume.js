// The TV's own volume, through the calls the VIDAA browser's user scripts put
// on the window. They read and write the set's soundVolume and soundMute
// settings in the TV's tvinfo service.
//
// A write returns before the service answers and says nothing of a refusal, so
// each one is followed by reading the setting back. On firmware U09.60 the
// service takes a page's write of soundMute and turns down one of soundVolume,
// which asks for a permission a web app isn't given. The remote's own volume
// and mute keys never reach the page; the TV acts on them itself.

const READ_BACK_MS = 1000;
const READ_BACK_STEP_MS = 200;

const call = (name, ...args) => {
	const fn = typeof window !== 'undefined' ? window[name] : null;
	if (typeof fn !== 'function') throw new Error(`${name} unavailable`);
	return fn(...args);
};

const isMuted = (value) => value === true || value === 1 || value === '1' || value === 'true';

// Whether the setting comes to read as wanted before READ_BACK_MS is up.
const settles = async (read, wanted) => {
	for (let waited = 0; ; waited += READ_BACK_STEP_MS) {
		if (read() === wanted) return true;
		if (waited >= READ_BACK_MS) return false;
		await new Promise((resolve) => setTimeout(resolve, READ_BACK_STEP_MS));
	}
};

// The level from 0 to 100 and whether the set is muted, or null where there's no volume to read.
export const getVolumeState = async () => {
	try {
		const volume = Number(call('Hisense_GetVolume'));
		if (!Number.isFinite(volume)) return null;
		return {volume, muted: isMuted(call('Hisense_GetMute'))};
	} catch (e) {
		return null;
	}
};

export const setVolume = async (level) => {
	const target = Math.max(0, Math.min(100, Math.round(level)));
	try {
		call('Hisense_SetVolume', target);
		return await settles(() => Number(call('Hisense_GetVolume')), target);
	} catch (e) {
		return false;
	}
};

// There is no Hisense_SetMute; the setter underneath the Hisense_* calls takes soundMute.
export const setMuted = async (muted) => {
	try {
		call('TvInfo_setParam', 'soundMute', muted ? 1 : 0);
		return await settles(() => isMuted(call('Hisense_GetMute')), !!muted);
	} catch (e) {
		return false;
	}
};
