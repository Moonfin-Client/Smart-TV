// Self-check for avatarPack.js: node src/utils/avatarPack.check.mjs
import assert from 'node:assert/strict'
import { avatarGroups, base64ToBlob, canChooseAvatar, isUsableWebpBase64 } from './avatarPack.js'
import { siloAvatarUrl } from './siloUrls.js'

const ping = { avatarsSupported: true }
const user = (policy) => ({ Policy: policy })

// Jellyfin and Emby: an admin or a user with preference access, and only when the ping offers the pack.
for (const serverType of ['jellyfin', 'emby']) {
  assert.equal(canChooseAvatar({ ping, serverType, user: user({ IsAdministrator: true }) }), true)
  assert.equal(canChooseAvatar({ ping, serverType, user: user({ EnableUserPreferenceAccess: true }) }), true)
  assert.equal(canChooseAvatar({ ping, serverType, user: user({ EnableUserPreferenceAccess: false }) }), false)
  assert.equal(canChooseAvatar({ ping, serverType, user: {} }), false)
  assert.equal(canChooseAvatar({ ping: {}, serverType, user: user({ IsAdministrator: true }) }), false)
  assert.equal(canChooseAvatar({ ping: null, serverType, user: user({ IsAdministrator: true }) }), false)
  assert.equal(canChooseAvatar({ ping: { avatarsSupported: 'true' }, serverType, user: user({ IsAdministrator: true }) }), false)
}
// Silo goes by whether it takes uploads, and not through the Fire TV or Xbox shell.
assert.equal(canChooseAvatar({ ping, serverType: 'silo', user: { SiloAvatarUploads: true } }), true)
assert.equal(canChooseAvatar({ ping, serverType: 'silo', user: { SiloAvatarUploads: false } }), false)
assert.equal(canChooseAvatar({ ping, serverType: 'silo', user: { SiloAvatarUploads: true }, shellRelay: true }), false)
// Plex never, whatever the user is.
assert.equal(canChooseAvatar({ ping, serverType: 'plex', user: user({ IsAdministrator: true }) }), false)

const groups = avatarGroups({
  version: 2,
  avatars: [
    { id: 'avatar-001', group: 'people', label: 'a' },
    { id: 'avatar-141', group: 'animals', label: 'b' },
    { id: '', group: 'people' },
    null,
    { id: 'avatar-002', group: 'people', label: 'c' },
  ],
})
assert.equal(groups.version, '2')
assert.deepEqual(groups.people.map((a) => a.id), ['avatar-001', 'avatar-002'])
assert.deepEqual(groups.animals.map((a) => a.id), ['avatar-141'])
assert.deepEqual(avatarGroups(null), { version: '1', people: [], animals: [] })

// Only a whole WebP in plain base64 goes up, since Jellyfin 10.10 drops the old picture before it reads a bad body.
const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([30, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(18, 1)]).toString('base64')
assert.equal(isUsableWebpBase64(webp), true)
assert.equal(isUsableWebpBase64(''), false)
assert.equal(isUsableWebpBase64(null), false)
assert.equal(isUsableWebpBase64(webp.slice(0, -1)), false)
assert.equal(isUsableWebpBase64(`${webp.slice(0, 40)}\n${webp.slice(40)}`), false)
assert.equal(isUsableWebpBase64(Buffer.from('<html>not found</html>!!').toString('base64')), false)
assert.equal(isUsableWebpBase64(Buffer.from('\x89PNG\r\n\x1a\n0000000000').toString('base64')), false)

// Silo's multipart upload carries the same bytes.
const blob = base64ToBlob(webp, 'image/webp')
assert.equal(blob.type, 'image/webp')
assert.deepEqual(Buffer.from(await blob.arrayBuffer()), Buffer.from(webp, 'base64'))

// An uploaded Silo avatar gets a new address with each upload, and a preset keeps its own.
const uploaded = { avatar_source: 'upload', avatar_url: '/api/v2/profiles/7/avatar?sig=a', updated_at: '2026-12-12T10:00:00Z' }
assert.equal(siloAvatarUrl(uploaded), '/api/v2/profiles/7/avatar?sig=a#v=2026-12-12T10%3A00%3A00Z')
assert.notEqual(siloAvatarUrl({ ...uploaded, updated_at: '2026-12-12T10:05:00Z' }), siloAvatarUrl(uploaded))
assert.equal(siloAvatarUrl({ avatar_source: 'preset', avatar_url: '/presets/fox.svg', updated_at: 'x' }), '/presets/fox.svg')
console.log('avatarPack ok')
