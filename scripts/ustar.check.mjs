// The tar writer the VIDAA packager uses: what it writes is read back here block by block, and by
// tar(1) where there is one, GNU or BSD.
//   node scripts/ustar.check.mjs
import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ustarGz } from './ustar.mjs'

const deep = './jellyfin-moonfin/www/' + 'assets-with-a-long-name/'.repeat(4) + 'chunk-0123456789abcdef.js'
assert.ok(Buffer.byteLength(deep) > 100, 'one path needs the prefix field')
const files = [
  { path: './control', data: Buffer.from('Package: x\n') },
  { path: './postinst', data: Buffer.from('#!/bin/sh\n'), mode: 0o755 },
  { path: './jellyfin-moonfin/www/empty.txt', data: Buffer.alloc(0) },
  { path: './jellyfin-moonfin/www/block.bin', data: Buffer.alloc(512, 7) },
  { path: deep, data: Buffer.alloc(1300, 1) },
]
const archive = ustarGz(files, { mtime: 1700000000 })
const tar = gunzipSync(archive)
assert.equal(tar.length % 512, 0)

const field = (block, offset, width) => block.subarray(offset, offset + width).toString('utf8').replace(/\0.*$/s, '')
const read = []
let at = 0
while (tar[at] !== 0) {
  const block = tar.subarray(at, at + 512)
  const sum = block.reduce((total, byte, i) => total + (i >= 148 && i < 156 ? 32 : byte), 0)
  assert.equal(parseInt(field(block, 148, 8), 8), sum, 'header checksum')
  assert.equal(block.subarray(257, 265).toString('latin1'), 'ustar\x0000')
  assert.equal(field(block, 156, 1), '0', 'a regular file, never a directory')
  assert.equal(parseInt(field(block, 108, 8), 8), 0, 'uid')
  assert.equal(parseInt(field(block, 116, 8), 8), 0, 'gid')
  assert.equal(field(block, 265, 32), 'root')
  assert.equal(field(block, 297, 32), 'root')
  assert.equal(parseInt(field(block, 136, 12), 8), 1700000000)
  const prefix = field(block, 345, 155)
  const size = parseInt(field(block, 124, 12), 8)
  read.push({
    path: (prefix ? prefix + '/' : '') + field(block, 0, 100),
    mode: parseInt(field(block, 100, 8), 8),
    data: tar.subarray(at + 512, at + 512 + size),
  })
  at += 512 + Math.ceil(size / 512) * 512
}
assert.deepEqual(read.map((f) => f.path), files.map((f) => f.path))
assert.deepEqual(read.map((f) => f.mode), [0o644, 0o755, 0o644, 0o644, 0o644])
files.forEach((f, i) => assert.ok(read[i].data.equals(f.data), f.path))
assert.ok(tar.subarray(at).every((byte) => byte === 0) && tar.length - at >= 1024, 'two empty blocks end it')

assert.throws(() => ustarGz([{ path: './' + 'x'.repeat(120), data: Buffer.alloc(0) }]), /too long/)

// tar(1) lists the same files, owned by root.
if (spawnSync('tar', ['--version']).status === 0) {
  const dir = mkdtempSync(join(tmpdir(), 'ustar-check-'))
  try {
    const file = join(dir, 'a.tar.gz')
    writeFileSync(file, archive)
    const names = spawnSync('tar', ['-tzf', file], { encoding: 'utf8' })
    assert.equal(names.status, 0, names.stderr)
    assert.deepEqual(names.stdout.trim().split('\n'), files.map((f) => f.path))
    const long = spawnSync('tar', ['-tvzf', file], { encoding: 'utf8' })
    assert.equal(long.status, 0, long.stderr)
    for (const line of long.stdout.trim().split('\n')) assert.match(line, /root|\b0\/0\b/, line)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
console.log('ustar ok')
