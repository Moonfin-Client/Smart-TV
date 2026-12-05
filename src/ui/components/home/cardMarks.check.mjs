// Self-check for the anime pill among a card's poster labels: node src/ui/components/home/cardMarks.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const stub = (src) => `data:text/javascript,${encodeURIComponent(src)}`
const STUBS = {
  // The admin's look and the card's answer listener, set and called by the checks below.
  'services/posterBadgesApi': stub("const NONE = []; export const posterBadgesFor = () => NONE; export const posterBadgesPerCorner = () => 2; export const posterLabelLook = () => globalThis.look ?? null; export const posterLabelsBase = () => ''; export const watchPosterBadges = (id, f) => { globalThis.answer = f; return () => {} }"),
  'services/animeMarkersApi': stub("export const animeLabelStyle = () => 'full'; export const areAnimeMarkersEnabled = () => true; export const audioForItem = () => null; export const fetchItemMarkers = async () => ({}); export const fetchSeriesMarkers = async () => null; export const markerForEpisode = () => null"),
  'services/incompleteRecordings': stub('export const incompleteRecordingFor = () => null; export const onIncompleteRecordings = () => () => {}'),
}
registerHooks({
  resolve(spec, ctx, next) {
    const m = /\/(services\/posterBadgesApi|services\/animeMarkersApi|services\/incompleteRecordings)(\.js)?$/.exec(spec)
    if (m) return { url: STUBS[m[1]], shortCircuit: true }
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { labelSets, watchMarks } = await import('./cardMarks.js')

const card = { labelsId: 'a', labelsTop: 8, labelsTopRight: 8, labelsBottom: 8 }
const anime = { marker: { kind: 'Filler' }, audio: null }
const drawn = (on = card) => labelSets([], on, 300, 450, false, () => {}, { anime })[0].nodes

// Without the admin's look the pill stays outlined in its tone, with its own text color.
let pill = drawn()
assert.equal(pill.texts[0].text, 'Filler')
assert.equal(pill.pills[0].bc, '#ff8a00ff')
assert.equal(pill.texts[0].ink, '#ffc48aff')

// With it, the pill wears the look like the labels beside it.
globalThis.look = { style: 'dark', opacity: 100, size: 'medium', shape: 'pill' }
pill = drawn()
assert.equal(pill.pills[0].bw, 0)
assert.equal(pill.pills[0].r, pill.pills[0].h / 2)
assert.equal(pill.texts[0].ink, '#ff8a00ff')

// A row without labels, or a user who turned them off, keeps the outline.
pill = drawn({ ...card, labelsId: '' })
assert.equal(pill.pills[0].bc, '#ff8a00ff')
assert.equal(pill.texts[0].ink, '#ffc48aff')

// A look that arrives while the card has no labels still redraws it, once.
delete globalThis.look
let redraws = 0
const watch = watchMarks({ raw: { Id: 'a' }, labelsId: 'a' }, () => redraws++)
globalThis.answer()
assert.equal(redraws, 0)
globalThis.look = { style: 'dark', opacity: 100, size: 'medium', shape: 'rounded' }
globalThis.answer()
globalThis.answer()
assert.equal(redraws, 1)
watch.stop()

console.log('cardMarks ok')
