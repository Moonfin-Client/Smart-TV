// Decides whether the first run setup wizard runs, and for which steps.
//
// The app asks this after sign in, so shouldRun stays a storage read and
// never touches the network. Anything slow happens inside the wizard itself.

import {getFromStorage, saveToStorage} from '../services/storage';

// Bumped only when a release adds a step that earns its place. Everything
// already answered stays answered.
const SETUP_WIZARD_VERSION = 1;

const STORE_KEY = 'setupWizard';

// Which questions the wizard can ask, in the order shown. The navbar leads
// because it's the frame everything after it sits in. The tour isn't listed,
// since it asks nothing that could already have been answered.
const SETUP_QUESTION_STEPS = [
	{step: 'navbar', settingKey: 'navbarPosition'},
	{step: 'mediaBar', settingKey: 'featuredBarStyle'},
	{step: 'homeRows', settingKey: 'homeRowsStyle'},
	{step: 'detailStyle', settingKey: 'detailScreenStyle'}
];

// The style setting for the bar at each navbar position. The style step follows the navbar
// question and asks about the bar picked there.
export const NAVBAR_STYLE_KEYS = {top: 'topNavbarStyle', left: 'sidebarStyle'};

export const SETUP_QUESTION_KEYS = SETUP_QUESTION_STEPS.map((entry) => entry.settingKey)
	.concat(Object.keys(NAVBAR_STYLE_KEYS).map((position) => NAVBAR_STYLE_KEYS[position]));

// The settings store rewrites its whole blob on every save, so key presence
// alone can't say whether a person ever chose a value. The settings code
// reports here instead, when a value is present in the stored blob at load,
// carried by a server profile, or written by hand.
const answeredKeys = {};

// Set when a run is abandoned because the server was out of reach or its
// settings never arrived. Without it the app would send the user straight back
// in and strand them. In memory only, so the next launch tries again.
let deferredThisLaunch = false;

// Set while a rerun from settings is in flight, so the gate keeps answering yes
// even though the server is already marked as set up.
let rerunning = false;

export const noteAnsweredSettings = (keys) => {
	for (const key of keys) {
		if (SETUP_QUESTION_KEYS.indexOf(key) !== -1) answeredKeys[key] = true;
	}
};

// Keyed the same way the multi server records are, so moving a server to a new
// URL doesn't read as one nobody has set up yet.
const normalizeUrl = (serverUrl) => (serverUrl || '')
	.replace(/^https?:\/\//i, '')
	.replace(/\/+$/, '')
	.toLowerCase();

const serverKeyFor = (serverId, serverUrl, userId) => {
	if (!userId) return null;
	const base = serverId || normalizeUrl(serverUrl);
	if (!base) return null;
	return base + '_' + userId;
};

// The steps still worth asking, in order. Anything already chosen drops out,
// which on a second device usually empties the list entirely and finishes the
// wizard without drawing a frame. A deliberate rerun asks everything, because
// going looking for it says more than the stored values do.
export const remainingSteps = () => {
	const steps = SETUP_QUESTION_STEPS
		.filter((entry) => rerunning || !answeredKeys[entry.settingKey])
		.map((entry) => entry.step);
	// Tied to the navbar question: a user whose other answers came over from
	// another device would otherwise get a wizard asking only this.
	if (steps[0] === 'navbar') steps.splice(1, 0, 'navbarStyle');
	// The tour only pays for itself alongside something else. On its own it's
	// a splash screen between the user and the app they came to open.
	if (steps.length === 0) return [];
	return steps.concat(['tour']);
};

// The navbar positions whose bar style is already set. A rerun asks it again whatever is stored.
export const answeredNavbarStyles = () => (rerunning ? [] : Object.keys(NAVBAR_STYLE_KEYS)
	.filter((position) => answeredKeys[NAVBAR_STYLE_KEYS[position]]));

// [steps] as the user sees them with the navbar at [position]. The style step drops out when
// that bar's style is in [answeredStyles].
export const visibleSteps = (steps, position, answeredStyles) => steps.filter((step) => (
	step !== 'navbarStyle' || answeredStyles.indexOf(position) < 0
));

export const shouldRun = async (serverId, serverUrl, userId) => {
	if (rerunning) return true;
	if (deferredThisLaunch) return false;
	const serverKey = serverKeyFor(serverId, serverUrl, userId);
	if (!serverKey) return false;
	const map = await getFromStorage(STORE_KEY).catch(() => null);
	if (map && map[serverKey] >= SETUP_WIZARD_VERSION) return false;
	return remainingSteps().length > 0;
};

// Stand down for the rest of this launch without marking anything done.
export const deferThisLaunch = () => {
	// shouldRun answers true for a rerun before it looks at anything else, so
	// leaving the flag set would send the app straight back here.
	rerunning = false;
	deferredThisLaunch = true;
};

// Marks this server and user as set up, whether they answered every question
// or skipped the lot. Skipping is an answer, it means stop asking.
export const markComplete = async (serverId, serverUrl, userId) => {
	rerunning = false;
	const serverKey = serverKeyFor(serverId, serverUrl, userId);
	if (!serverKey) return;
	const map = (await getFromStorage(STORE_KEY).catch(() => null)) || {};
	map[serverKey] = SETUP_WIZARD_VERSION;
	await saveToStorage(STORE_KEY, map);
};

// Asks every question again, whatever the stored values say. Cleared by
// markComplete, which every way out of the wizard goes through.
export const beginRerun = () => {
	rerunning = true;
	deferredThisLaunch = false;
};
