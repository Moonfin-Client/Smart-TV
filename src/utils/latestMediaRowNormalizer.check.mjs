import assert from 'node:assert/strict'
import { normalizeLatestMediaItems, withSeriesUserData } from './latestMediaRowNormalizer.js'

// A show folded from an episode gets its series' counts back, a show sent as a series keeps its own.
const cards = normalizeLatestMediaItems(
  [
    { Id: 'e1', Type: 'Episode', SeriesId: 's1', SeriesName: 'Show', UserData: { Played: false } },
    { Id: 's2', Type: 'Series', Name: 'Other', UserData: { UnplayedItemCount: 2 } },
    { Id: 'm1', Type: 'Movie', Name: 'Film' },
  ],
  { collectionType: 'tvshows' }
)
let asked = null
const hydrated = await withSeriesUserData(cards, async (q) => {
  asked = q
  return { Items: [{ Id: 's1', UserData: { UnplayedItemCount: 5 } }] }
})
assert.equal(asked.Ids, 's1')
assert.equal(hydrated[0].UserData.UnplayedItemCount, 5)
assert.equal(hydrated[1].UserData.UnplayedItemCount, 2)
assert.equal(hydrated[2], cards[2])

// A failed or slow read leaves the cards alone.
const failed = await withSeriesUserData(cards, async () => { throw new Error('down') })
assert.deepEqual(failed, cards)
const slow = await withSeriesUserData(cards, () => new Promise(() => {}), 20)
assert.deepEqual(slow, cards)

// Nothing folded means no read at all.
let reads = 0
await withSeriesUserData([{ Id: 'm1', Type: 'Movie' }], async () => { reads++ })
assert.equal(reads, 0)
