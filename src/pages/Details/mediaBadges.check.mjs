// The resolution on the details chips and library cards.   node --conditions=browser src/pages/Details/mediaBadges.check.mjs
import assert from 'node:assert/strict'
import { stubUnloadable } from '../../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { getMediaBadges } = await import('./detailsMedia.js')
const { cardSubtitle } = await import('../Library/libraryModel.js')

const source = (Width, Height, more) => ({ MediaStreams: [{ Type: 'Video', Width, Height, ...more }] })
const chip = (item, version) => getMediaBadges(item, version).find((b) => b.type === 'badgeResolution')?.label
const cases = [
  [[7680, 4320], '8K'],
  [[3840, 1600], '4K'],
  [[3600, 2160], '4K'],
  [[2560, 1440], '1440p'],
  [[1920, 800], '1080p'],
  [[1440, 1080], '1080p'],
  [[1920, 1080, { IsInterlaced: true }], '1080i'],
  [[960, 720], '720p'],
  [[720, 480], '480p'],
  [[320, 240], 'SD'],
  [[1920, undefined], undefined],
]
for (const [args, label] of cases) {
  const item = { Type: 'Movie', MediaSources: [source(...args)] }
  assert.equal(chip(item), label, args.slice(0, 2).join('x'))
  assert.equal(cardSubtitle(item, false, true), label ? `• ${label}` : null)
}

// The chip follows the picked version, not the item's own streams.
const versions = { ...source(3840, 2160), MediaSources: [source(3840, 2160), source(1440, 1080)] }
assert.equal(chip(versions, 0), '4K')
assert.equal(chip(versions, 1), '1080p')

// A library card reads the streams a list sends on the item itself.
assert.equal(cardSubtitle({ Type: 'Movie', ProductionYear: 2008, ...source(1440, 1080) }, false, true), '2008  • 1080p')
