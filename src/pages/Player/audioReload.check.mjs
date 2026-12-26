// Exercise the actual player handlers with delayed server replies and no TV renderer.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { parseSync } from '@babel/core'

const source = readFileSync(new URL('./Player.jsx', import.meta.url), 'utf8')
const ast = parseSync(source, { parserOpts: { plugins: ['jsx'] } })
const player = ast.program.body.find((n) => n.type === 'ExportDefaultDeclaration').declaration
const names = ['selectAudio', 'reloadWithAudio', 'reloadPos', 'aimSeek', 'reopenAt', 'restart', 'keptTracks']
const handlers = player.body.body.filter((n) => n.type === 'FunctionDeclaration' && names.includes(n.id.name))
const tick = () => new Promise((resolve) => setImmediate(resolve))
const TICKS = 10000000
const offer = (index, serverSeek = true) => ({
  url: 'stream', playSessionId: 'p' + index, playMethod: 'DirectStream',
  serverSelectsAudio: true, serverSeek, selectedAudioStreamIndex: index,
  startPositionTicks: 10 * TICKS, audioStreams: [{ index: 1 }, { index: 2 }, { index: 3 }],
})
const my = { info: offer(1), pos: 10, startGen: 1, audioIndex: 1 }
const pending = [], opened = [], saved = [], messages = []
const ctx = {
  my, s: { audioAt: 1 }, TICKS, gone: false,
  engine: { isPaused: () => false, seeksThroughServer: () => true, usesAvplay: () => false, switchAudio: () => true },
  settings: { all: () => ({}) }, serverLogger: { playback() {} },
  isHdrOutput: () => false, transcodesAudioCodec: () => false, reportStartAt() {},
  saveAudioPref: (_, index) => saved.push(index), toast: (message) => messages.push(message), $L: (text) => text,
  openInfo: async (info, at) => opened.push([info.selectedAudioStreamIndex, at, info.startPositionTicks]),
  playback: {
    PlayMethod: { DirectPlay: 'DirectPlay', Transcode: 'Transcode' },
    isEndedOnServer: () => false, updateCurrentSession() {},
    changeAudioStream: (index, ticks, _, stale) => new Promise((resolve, reject) => pending.push({ index, ticks, stale, resolve, reject })),
    reanchorAt: (ticks, info) => ({ ...info, startPositionTicks: ticks, playSessionId: info.playSessionId + '-seek' }),
  },
}
runInNewContext(handlers.map((n) => source.slice(n.start, n.end)).join('\n'), ctx)

// The old track can reopen while the server is still negotiating the new one.
const switchTrack = ctx.selectAudio(2)
await tick()
await ctx.reopenAt(40)
assert.equal(ctx.s.audioAt, 1)
assert.equal(pending[0].stale(), false)
pending.shift().resolve(offer(2))
await switchTrack
assert.deepEqual(opened, [[1, 40, 40 * TICKS], [2, 40, 40 * TICKS]])
assert.deepEqual(saved, [2])

// Choosing the same index again after another pick must not revive the first reply.
const first = ctx.selectAudio(1)
await tick()
ctx.aimSeek(0)
const middle = ctx.selectAudio(3)
const last = ctx.selectAudio(1)
assert.equal(pending[0].stale(), true)
pending.shift().resolve(offer(1))
await tick()
assert.equal(opened.length, 2)
assert.equal(pending[0].index, 1)
assert.equal(pending[0].ticks, 0)
ctx.aimSeek(7)
pending.shift().resolve(offer(1, false))
await Promise.all([first, middle, last])
assert.deepEqual(opened.at(-1).slice(0, 2), [1, 7])
assert.deepEqual(saved, [2, 1])

const failed = ctx.selectAudio(2)
await tick()
pending.shift().reject(new Error('offline'))
await failed
assert.equal(ctx.s.audioAt, 1)
assert.equal(ctx.s.buffering, false)
assert.equal(messages.length, 1)

const previous = ctx.selectAudio(3)
await tick()
my.startGen++
assert.equal(pending[0].stale(), true)
pending.shift().resolve(offer(3))
await previous
assert.equal(opened.length, 3)
assert.deepEqual(saved, [2, 1])

my.info = { ...offer(1, false), serverSelectsAudio: false, playMethod: 'DirectPlay' }
await ctx.selectAudio(2)
assert.equal(ctx.s.audioAt, 2)
assert.deepEqual(saved, [2, 1, 2])
assert.equal(pending.length, 0)

// A Silo seek can move to a different file with its own audio indexes.
my.info = { ...offer(2, false), serverSelectsAudio: false, mediaSourceId: 'old', mediaSource: { SiloDelivery: true } }
ctx.playback.reanchorAt = (ticks, info) => ({
  ...info, mediaSourceId: 'new', defaultAudioStreamIndex: 3, startPositionTicks: ticks,
})
const oldFile = ctx.selectAudio(1)
await tick()
const oldInfo = my.info
await ctx.reopenAt(40)
pending.shift().resolve(oldInfo)
await oldFile
assert.equal(opened.length, 4)
assert.equal(my.info.mediaSourceId, 'new')
assert.equal(ctx.s.audioAt, 3)
console.log('audioReload.check: ok')
