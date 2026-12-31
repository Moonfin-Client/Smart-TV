// node src/ui/components/previews/mediaBarMath.check.mjs
// The slides a media bar previews with, and its stand-in's measured boxes.
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { sampleSlides, fallbackShapes, toBottomRight } = await import('./mediaBarMath.js')

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.02, `${msg}: ${a} vs ${b}`)

// The first series goes to the front with a sample of the label picked, and only while the banner is on.
const items = [{ Type: 'Movie', Id: 'a' }, { Type: 'Series', Id: 'b' }, { Type: 'Series', Id: 'c' }]
const ids = (out) => out.items.map((i) => i.Id).join('')
const labels = { featuredItemCount: 3, mediaBarNewReleaseBanner: true, mediaBarNewReleaseKinds: 'newSeries,newSeason,newEpisodes,newMovie' }
assert.equal(ids(sampleSlides(items, labels)), 'bac')
assert.deepEqual(sampleSlides(items, labels).releases, { b: { kind: 'newSeason', season: 2, tagline: '' } })
for (const off of [{ mediaBarNewReleaseBanner: false }, { mediaBarNewReleaseKinds: '' }]) {
  assert.deepEqual(sampleSlides(items, { ...labels, ...off }), { items, releases: {} })
}
assert.equal(sampleSlides(items, { ...labels, mediaBarNewReleaseKinds: 'newEpisodes' }).releases.b.kind, 'newEpisodes')
// Show Tagline draws a movie, with its tagline or a stand-in until it's turned off.
assert.equal(ids(sampleSlides(items, labels, 'mediaBarNewMovieDetail')), 'abc')
assert.ok(sampleSlides(items, labels, 'mediaBarNewMovieDetail').releases.a.tagline)
assert.equal(sampleSlides(items, { ...labels, mediaBarNewMovieDetail: false }, 'mediaBarNewMovieDetail').releases.a.tagline, '')
// Item Count takes the first titles or goes round again, and a missing count reads as the default of 10.
assert.equal(ids(sampleSlides(items, { featuredItemCount: 2 })), 'ab')
assert.equal(ids(sampleSlides(items, {})), 'abcabcabca')
assert.equal(sampleSlides([], {}).items.length, 0)

// The stand ins match the wizard's measured boxes.
const t = { onSurfaceA: (a) => `a${a}` }
const moonFall = fallbackShapes('moonfin', t)
assert.deepEqual([moonFall[1].x, moonFall[1].y, moonFall[2].y], [8, 137, 144])
const gallery = fallbackShapes('gallery', t)
assert.deepEqual(gallery.map((p) => p.x), [109, 129, 149, 177, 197])
near(toBottomRight(320, 140), 156.37, 'to bottom right on 320 by 140')

console.log('mediaBarMath ok')
