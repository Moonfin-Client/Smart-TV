// The avatar pack Moonbase serves: who may pick from it, its two tabs, and the checks on a picture before it's uploaded.

// Jellyfin and Emby let an admin or a user with preference access change their own picture. Emby doesn't enforce that,
// so the app does. Silo says whether it takes uploaded avatars, and Plex has no user pictures. Silo on Fire TV and Xbox
// is reached through the shell, which only carries text bodies, so its multipart upload can't get there.
export const canChooseAvatar = ({ping, serverType, user, shellRelay = false}) => {
	if (!ping || ping.avatarsSupported !== true || !user) return false;
	if (serverType === 'silo') return user.SiloAvatarUploads === true && !shellRelay;
	if (serverType !== 'jellyfin' && serverType !== 'emby') return false;
	const policy = user.Policy || {};
	return policy.IsAdministrator === true || policy.EnableUserPreferenceAccess === true;
};

// The manifest as the picker's People and Animals tabs, in the pack's order.
export const avatarGroups = (manifest) => {
	const list = (manifest && Array.isArray(manifest.avatars) ? manifest.avatars : []).filter((a) => a && typeof a.id === 'string' && a.id);
	return {
		version: String((manifest && manifest.version) || '1'),
		people: list.filter((a) => a.group === 'people'),
		animals: list.filter((a) => a.group === 'animals')
	};
};

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

// Jellyfin 10.10 clears the old picture before it reads the body, and a body that isn't base64 leaves the user unable to
// set or remove a picture again, so only a whole WebP goes up.
export const isUsableWebpBase64 = (text) => {
	if (typeof text !== 'string' || !text || text.length % 4 !== 0 || !BASE64.test(text)) return false;
	try {
		const head = atob(text.slice(0, 16));
		return head.slice(0, 4) === 'RIFF' && head.slice(8, 12) === 'WEBP' && atob(text).length > 12;
	} catch (e) {
		return false;
	}
};

export const base64ToBlob = (text, type) => {
	const raw = atob(text);
	const bytes = new Uint8Array(raw.length);
	for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
	return new Blob([bytes], {type});
};
