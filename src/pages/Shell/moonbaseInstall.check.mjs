// node src/pages/Shell/moonbaseInstall.check.mjs
import assert from 'node:assert/strict'

const { MOONBASE_MANIFEST_URL, canInstallMoonbase, installMoonbase, moonbaseFeatures, moonbaseGuideUrl } = await import('./moonbaseInstall.js')

// Only a Jellyfin admin installs from the app.
assert.equal(canInstallMoonbase('jellyfin', true), true)
assert.equal(canInstallMoonbase('jellyfin', false), false)
for (const type of ['emby', 'plex', 'silo']) assert.equal(canInstallMoonbase(type, true), false, type)

// The guide opens at the server's own section.
assert.ok(moonbaseGuideUrl('silo').endsWith('/wiki/Installation#silo'))
assert.ok(moonbaseGuideUrl(null).endsWith('#jellyfin'))

// Plex and Silo get the shorter list, and Silo has no games or calendar.
const has = (type, text) => moonbaseFeatures(type).indexOf(text) >= 0
assert.equal(has('jellyfin', 'Seerr requests'), true)
assert.equal(has('emby', 'Retro games with synced saves'), true)
assert.equal(has('plex', 'Seerr requests'), false)
assert.equal(has('plex', 'Retro games with synced saves'), true)
assert.equal(has('silo', 'Retro games with synced saves'), false)
assert.equal(has('plex', "A calendar of what's coming up"), true)
assert.equal(has('silo', "A calendar of what's coming up"), false)
assert.equal(has('silo', 'Your own order for each collection'), true)
assert.equal(has('jellyfin', 'Your own order for each collection'), false)

// The repository is added once, turned back on if it was off, and the others are kept.
const server = (repos) => {
  const calls = []
  return {
    calls,
    getRepositories: async () => repos,
    setRepositories: async (next) => calls.push(['repos', next]),
    installPackage: async (name, params) => calls.push(['install', name, params]),
  }
}
const other = { Name: 'Other', Url: 'http://other/manifest.json', Enabled: true }
let api = server([other])
await installMoonbase(api)
assert.deepEqual(api.calls[0], ['repos', [other, { Name: 'Moonbase', Url: MOONBASE_MANIFEST_URL, Enabled: true }]])
assert.equal(api.calls[1][0], 'install')
assert.equal(api.calls[1][1], 'Moonbase')
assert.equal(api.calls[1][2].repositoryUrl, MOONBASE_MANIFEST_URL)

api = server([other, { Name: 'Moonbase', Url: MOONBASE_MANIFEST_URL, Enabled: false }])
await installMoonbase(api)
assert.deepEqual(api.calls[0][1].map((r) => r.Enabled), [true, true])
assert.equal(api.calls[0][1].length, 2)

api = server([{ Name: 'Moonbase', Url: MOONBASE_MANIFEST_URL, Enabled: true }])
await installMoonbase(api)
assert.deepEqual(api.calls.map((c) => c[0]), ['install'])

api = server(null)
await installMoonbase(api)
assert.equal(api.calls[0][1].length, 1)

console.log('moonbaseInstall ok')
