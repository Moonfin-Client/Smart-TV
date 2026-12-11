// Self-check that a page keeps back its description by its type's switch:
// node src/pages/Details/description.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (/services\/i18n(\.js)?$/.test(spec)) return { url: 'data:text/javascript,export default (s) => s', shortCircuit: true }
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { hidesMediaDescription } = await import('./detailsMedia.js')
const { kidsModeSettings } = await import('../../utils/kidsMode.js')

const hides = (type, settings) => hidesMediaDescription({ Type: type }, settings)
const old = { hideDetailsMediaDescription: true }
assert.equal(hides('Movie', old) && hides('Episode', old), true, 'the old switch hides movies and episodes while their own are unset')
assert.equal(hides('Series', old) || hides('Season', old) || hides('BoxSet', old), false, 'but never a show, a season or a collection')

const switches = { ...old, hideDetailsMediaDescriptionMovie: false, hideDetailsMediaDescriptionShow: true, hideDetailsMediaDescriptionBoxSet: true }
assert.equal(hides('Movie', switches), false, 'a movie switch that\'s set wins over the old one')
assert.equal(hides('Series', switches) && hides('BoxSet', switches), true, 'shows and collections follow their own switches')
assert.equal(hides('Person', switches) || hides(undefined, switches), false, 'other pages keep their text')
assert.equal(hidesMediaDescription({ Type: 'Series', _seerrMediaId: 1 }, switches), false, 'a Seerr title keeps its text')

const kids = kidsModeSettings({ kidsModeEnabled: true, ...switches })
assert.equal(['Movie', 'Series', 'Season', 'Episode', 'BoxSet'].every((type) => hides(type, kids)), true, 'Kids Mode hides it on every video page')
assert.equal(hidesMediaDescription({ Type: 'Movie', _seerrImdbId: 'tt1' }, kids), true, 'Seerr ones too')
assert.equal(hides('Person', kids) || hides('MusicAlbum', kids), false, 'but nothing else')

// The tagline follows its own switch only, and comes trimmed.
const { detailTagline } = await import('../../utils/overviewText.js')
const every = () => true
const noTagline = (id) => id !== 'tagline'
assert.equal(detailTagline({ Taglines: ['  In space no one can hear you scream. '] }, every), 'In space no one can hear you scream.', 'a tagline comes trimmed')
assert.equal(detailTagline({ Taglines: ['A tagline'] }, noTagline), '', 'the Tagline switch hides it')
assert.equal(detailTagline({ Taglines: ['   '] }, every) || detailTagline({}, every) || detailTagline({ Taglines: [] }, every), '', 'a blank or missing tagline is none')
const { sectionVisibility } = await import('../../utils/detailSectionLayout.js')
assert.equal(detailTagline({ Type: 'Movie', Taglines: ['Kept'] }, sectionVisibility(['tagline'])), '', 'hidden through the stored section list')
assert.equal(hides('Movie', old) && detailTagline({ Type: 'Movie', Taglines: ['Kept'] }, every), 'Kept', 'Hide Media Description leaves the tagline alone')
console.log('description ok')
