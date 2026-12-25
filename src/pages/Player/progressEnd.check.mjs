import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServerSeek } from './serverSeek.js'
import { BAR } from '../../ui/components/player/osdLayout.js'

const player = readFileSync(new URL('./Player.jsx', import.meta.url), 'utf8')
const osd = readFileSync(new URL('../../ui/components/player/PlayerOsd.jsx', import.meta.url), 'utf8')
const fn = (name) => {
  const match = player.match(new RegExp('^  (?:async )?function ' + name + '\\([\\s\\S]*?^  }', 'm'))
  assert.ok(match, name)
  return match[0]
}
const createPlayer = new Function(
  's', 'my', 'getPlatform', 'party', 'seekTo', 'engine', 'cancel', 'later',
  'SKIP_END_WAIT_MS', 'gone', 'settings', 'props', 'showAirDate', 'shouldAutoAdvance',
  'autoAdvance', 'stopSession', 'router', 'closeStream', 'TICKS', 'SKIP_END_SECONDS', 'exit',
  [fn('seekAtProgress'), fn('endBySkip'), fn('onEnded'), fn('skipLanding'), fn('syncParty'), fn('closeAirDate'), 'return { seekAtProgress, onEnded, skipLanding, syncParty, closeAirDate }'].join('\n'),
)

function playerFixture({ platform = 'tizen', isLive = false, grouped = false, growing = false, dur = 100, next = true, air = false } = {}) {
  const calls = []
  const s = { dur, isLive, itemId: 'item' }
  const my = { serverSeek: createServerSeek(async () => {}), startGen: 1, growing, item: { Id: 'item' }, next: next && { Id: 'next' } }
  my.nextLookup = new Promise((resolve) => { my.loaded = resolve })
  let inGroup = grouped
  const { seekAtProgress, onEnded, skipLanding, syncParty, closeAirDate } = createPlayer(
    s, my, () => platform, { isInGroup: () => inGroup, state: () => ({}) }, (at) => calls.push(['seek', at]),
    { pause: () => calls.push(['pause']) }, () => {}, () => undefined,
    5000, false, { all: () => ({}), get: () => true }, {}, () => air && (my.airCard = true), () => true,
    async (finished) => calls.push(['advance', finished]), async (finished) => calls.push(['stop', finished]),
    { back: () => calls.push(['back']) }, async (finished, ended) => calls.push(['close', finished, ended]), 10000000, 2, (finished, ended) => calls.push(['exit', finished, ended]),
  )
  return { s, seekAtProgress, onEnded, skipLanding, closeAirDate, calls, my, group: (value) => { inGroup = value; syncParty() } }
}

assert.match(osd, /width=\{BAR\.W \+ 8\}/)
assert.match(player, /onSeekAt=\{seekAtProgress\}/)
const click = osd.match(/onPointerClick=\{(\(n, p\) => \{\r?\n\s*point\('progress'\)[\s\S]*?^\s*\})\}/m)
assert.ok(click, 'progress-bar pointer handler')
const pointerClick = new Function('point', 'props', 'localPoint', 'BAR', 'return ' + click[1])
const releaseAt = (fixture, x) => pointerClick(() => {}, { onSeekAt: fixture.seekAtProgress }, (_, p) => p, BAR)(null, { x })

const end = playerFixture()
releaseAt(end, BAR.W)
assert.deepEqual(end.calls, [['pause']])
end.my.loaded()
await new Promise(setImmediate)
await end.onEnded()
releaseAt(end, BAR.W)
assert.deepEqual(end.calls, [['pause'], ['advance', true]])

const nativeFirst = playerFixture()
nativeFirst.seekAtProgress(1)
await nativeFirst.onEnded()
nativeFirst.my.loaded()
await new Promise(setImmediate)
assert.deepEqual(nativeFirst.calls, [['pause'], ['advance', false]])

const near = playerFixture()
releaseAt(near, BAR.W * 0.99)
assert.deepEqual(near.calls, [['seek', 99]])
for (const opts of [{ platform: 'webos' }, { isLive: true }, { grouped: true }, { growing: true }]) {
  const unchanged = playerFixture(opts)
  unchanged.seekAtProgress(1)
  assert.deepEqual(unchanged.calls, [['seek', 100]])
}
const unknown = playerFixture({ dur: 0 })
unknown.seekAtProgress(1)
assert.deepEqual(unknown.calls, [])

const natural = playerFixture({ next: false })
await natural.onEnded()
assert.deepEqual(natural.calls, [['close', false, true], ['back']])
const intentional = playerFixture({ next: false })
await intentional.onEnded(true)
assert.deepEqual(intentional.calls, [['close', true, true], ['back']])
const air = playerFixture({ next: false, air: true })
await air.onEnded(true)
air.closeAirDate()
assert.deepEqual(air.calls, [['exit', true, true]])
const intro = playerFixture()
assert.equal(intro.skipLanding(80e7, 99e7, 'intro'), 99)
assert.equal(intro.skipLanding(80e7, 99e7, 'outro'), null)
const groupChange = playerFixture()
groupChange.seekAtProgress(1)
groupChange.group(true)
groupChange.group(false)
groupChange.my.loaded()
await new Promise(setImmediate)
assert.deepEqual(groupChange.calls, [['pause']])
function deferred() {
  let resolve
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}
const createReopen = new Function('s', 'my', 'engine', 'playback', 'TICKS', 'gone', 'keptTracks',
  'isHdrOutput', 'openInfo', 'reportStartAt', [fn('restart'), fn('reopenSiloAt'), 'return reopenSiloAt'].join('\n'))
for (const metadataFirst of [false, true]) {
  const f = playerFixture({ next: false })
  const response = deferred()
  const opened = deferred()
  const reopen = createReopen(f.s, f.my, { isPaused: () => false }, {
    PlayMethod: {}, reanchorAt: (ticks) => { f.calls.push(['request', ticks]); return response.promise },
  }, 1e7, false, () => ({}), () => false, async (_, at, tracks) => {
    f.calls.push(['open', at, tracks.hold])
    await opened.promise
  }, (ticks) => f.calls.push(['start', ticks]))
  f.my.serverSeek = createServerSeek((ticks) => reopen(ticks / 1e7, true))
  f.my.serverSeek(20e7)
  f.my.serverSeek(40e7)
  f.seekAtProgress(1)
  if (metadataFirst) f.my.loaded()
  response.resolve({ url: 'stream', mediaSource: { SiloDelivery: true } })
  await new Promise(setImmediate)
  assert.deepEqual(f.calls, [['request', 20e7], ['pause'], ['open', 20, true]])
  opened.resolve()
  await new Promise(setImmediate)
  if (!metadataFirst) {
    assert.deepEqual(f.calls, [['request', 20e7], ['pause'], ['open', 20, true], ['start', 20e7]])
    f.my.loaded()
    await new Promise(setImmediate)
  }
  assert.deepEqual(f.calls, [['request', 20e7], ['pause'], ['open', 20, true], ['start', 20e7], ['close', true, true], ['back']])
}
const waiting = playerFixture()
waiting.my.info = {}
waiting.seekAtProgress(1)
const checkPending = new Function('s', 'my', fn('checkPopups') + '\nreturn checkPopups')
// No next-up lookup or older seek's popup runs while the skip is waiting.
checkPending(waiting.s, waiting.my)(30)