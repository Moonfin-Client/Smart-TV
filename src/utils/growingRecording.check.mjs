// Self-check for growingRecording.js: node src/utils/growingRecording.check.mjs
import assert from 'node:assert/strict'
import { growingEmbyRecordingHls, growingLength } from './growingRecording.js'

// A recording still being written runs from when it began to its program's end, and anything else has no declared length.
const growing = { Type: 'Recording', Status: 'InProgress', StartDate: '2026-12-03T16:05:00Z', DateCreated: '2026-12-03T16:17:07Z', EndDate: '2026-12-03T16:25:00Z' }
assert.equal(growingLength(growing), 473)
assert.equal(growingLength({ ...growing, DateCreated: '0001-01-01T00:00:00Z' }), 1200)
assert.equal(growingLength({ ...growing, Status: 'Completed' }), 0)
assert.equal(growingLength({ ...growing, Type: 'Movie' }), 0)
assert.equal(growingLength({ ...growing, EndDate: null }), 0)
assert.equal(growingLength(null), 0)

// Emby's recording buffer only stands in for H.264 with audio an HLS player takes, and only on Emby.
const source = (video, ...audio) => ({ MediaStreams: [{ Type: 'Video', Codec: video }, ...audio.map((a) => ({ Type: 'Audio', Codec: a })), { Type: 'Subtitle', Codec: 'eia_608' }] })
assert.equal(growingEmbyRecordingHls(growing, source('h264', 'aac'), 'emby'), true)
assert.equal(growingEmbyRecordingHls(growing, source('H264', 'AC3', 'eac3'), 'emby'), true)
assert.equal(growingEmbyRecordingHls(growing, source('mpeg2video', 'ac3'), 'emby'), false)
assert.equal(growingEmbyRecordingHls(growing, source('h264', 'mp2'), 'emby'), false)
assert.equal(growingEmbyRecordingHls(growing, { MediaStreams: [] }, 'emby'), false)
assert.equal(growingEmbyRecordingHls(growing, source('h264', 'aac'), 'jellyfin'), false)
assert.equal(growingEmbyRecordingHls({ ...growing, Status: 'Completed' }, source('h264', 'aac'), 'emby'), false)
console.log('growingRecording ok')
