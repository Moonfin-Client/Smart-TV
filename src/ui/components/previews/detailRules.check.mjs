// Self-check for the details preview's rules: node src/ui/components/previews/detailRules.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { detailPrefs, detailSample, sampleRecord } = await import('./detailRules.js')
const { detailFallback } = await import('./detailFallback.js')

const items = [{ type: 'Series', title: 'Dark' }, { type: 'Movie', title: 'Heat' }, { type: 'Movie', title: 'Amelie', originalTitle: 'Le Fabuleux Destin' }]
assert.equal(detailSample(items, null).title, 'Heat', 'a film stands for every setting')
assert.equal(detailSample(items, 'hideDetailsMediaDescriptionShow').title, 'Dark')
assert.equal(detailSample(items, 'hideDetailsMediaDescriptionSeason').title, 'Heat', 'a type the samples lack falls to the film')
assert.equal(detailSample(items, 'detailOriginalTitleMode').title, 'Amelie')
assert.equal(detailSample(items.slice(0, 1), null).title, 'Dark')
assert.equal(detailSample([], null), null)

assert.equal(sampleRecord({ Name: 'Heat', UserData: { Played: true } }, null).UserData.Played, true)
assert.equal(sampleRecord({ Name: 'Heat' }, null).OriginalTitle, undefined)
assert.equal(sampleRecord({ Name: 'Heat' }, 'detailOriginalTitleMode').OriginalTitle, 'Original')
assert.equal(sampleRecord({ Name: 'Amelie', OriginalTitle: 'Le Fabuleux Destin' }, 'detailOriginalTitleMode').OriginalTitle, 'Le Fabuleux Destin')

assert.equal(detailPrefs({ detailScreenStyle: 'v9' }, 'v2', null).detailScreenStyle, 'v2')
assert.equal(detailPrefs({ themeScreenLayouts: true }, 'v2', null).themeScreenLayouts, false, 'a picked style draws over the theme layout')
assert.equal(detailPrefs({ themeScreenLayouts: true }, 'layout', null).themeScreenLayouts, true)
assert.equal(detailPrefs({}, 'v6', 'personalRatingStyle').detailButtonOrderTv[0], 'personalRating')
assert.equal(detailPrefs({}, 'v6', 'detailButtons').detailButtonOrderTv, undefined)
assert.equal(detailPrefs({ hideDetailsMediaDescriptionSeason: true }, 'v6', 'hideDetailsMediaDescriptionSeason').hideDetailsMediaDescriptionMovie, true)
assert.equal(detailPrefs({ hideDetailsMediaDescriptionSeason: true }, 'v6', null).hideDetailsMediaDescriptionMovie, undefined)

const t = { onSurfaceA: (a) => 'os' + a, surfaceA: (a) => 's' + a, surface: 's' }
assert.equal(detailFallback('v1', t).boxes.length, 4)
assert.deepEqual(detailFallback('layout', t).boxes, detailFallback('v6', t).boxes, "the theme layout's stand-in is Stage's")

console.log('detailRules ok')
