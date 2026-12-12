// Self-check that the old single description switch carries over to movies and episodes:
// node --conditions=browser src/state/settingsSync.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { profileToLocal, localToProfile, resolveFromEnvelope } = await import('./settingsSync.js')

const switches = (local) => ['Movie', 'Show', 'Season', 'Episode', 'BoxSet'].map((type) => local[`hideDetailsMediaDescription${type}`])
assert.deepEqual(switches(profileToLocal({ hideDetailsMediaDescription: true })), [true, undefined, undefined, true, undefined], 'the old switch fills in movies and episodes only')
assert.deepEqual(switches(profileToLocal({ hideDetailsMediaDescription: false })), [false, undefined, undefined, false, undefined], 'turned off too, so another device can bring the text back')
assert.deepEqual(
  switches(profileToLocal({ hideDetailsMediaDescription: true, hideDetailsMediaDescriptionMovie: false, hideDetailsMediaDescriptionShow: true })),
  [false, true, undefined, true, undefined],
  'a switch that\'s set keeps its value',
)

const resolved = resolveFromEnvelope({ tv: { hideDetailsMediaDescription: false }, global: { hideDetailsMediaDescriptionMovie: true } }, null, 'tv')
assert.equal(resolved.hideDetailsMediaDescriptionMovie, false, 'the old switch on the active profile beats a new one on global')
assert.equal(localToProfile({ detailScreenStyle: 'v10' }, ['detailScreenStyle']).detailScreenStyle, 'marquee', 'Marquee goes out by name')
assert.equal(profileToLocal({ detailScreenStyle: 'marquee' }).detailScreenStyle, 'v10', 'and comes back as v10')

const kids = resolveFromEnvelope({ global: { kidsModeShowIds: ['a'] } }, { kidsModeShowIds: ['b'], kidsModeMovieIds: ['m'] }, 'tv')
assert.deepEqual([kids.kidsModeShowIds, kids.kidsModeMovieIds, kids.kidsModeGameIds], [['a'], ['m'], []], 'a per-user pick beats the admin default, and a missing list clears')
assert.equal(localToProfile({ kidsModeShowIds: ['a'], kidsModeGrownUps: [{ userId: 'u', title: 'Mom' }] }).kidsModeShowIds, undefined, 'the picks are never pushed')
assert.equal(profileToLocal({ minimalistEpisodeDetails: true }).minimalistEpisodeDetails, true, 'Minimalist Episode Details comes in from the profile')
assert.equal(localToProfile({ minimalistEpisodeDetails: true }).minimalistEpisodeDetails, true, 'and goes out to it')
console.log('settings sync ok')
