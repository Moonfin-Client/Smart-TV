import assert from 'node:assert/strict'
import {execFileSync, spawnSync} from 'node:child_process'
import {mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {gunzipSync} from 'node:zlib'
import {readVidaaVersion, vidaaVersionFile} from './vidaa-version.mjs'

const readAr = (buffer) => {
  assert.equal(buffer.toString('ascii', 0, 8), '!<arch>\n')
  const entries = new Map()
  for (let offset = 8; offset < buffer.length;) {
    const header = buffer.subarray(offset, offset + 60)
    const name = header.toString('ascii', 0, 16).trim()
    const size = Number(header.toString('ascii', 48, 58).trim())
    offset += 60
    entries.set(name, buffer.subarray(offset, offset + size))
    offset += size + (size % 2)
  }
  return entries
}

const filesIn = (archive) => {
  const buffer = gunzipSync(archive)
  const entries = new Map()
  const field = (offset, start, end) => buffer.toString('utf8', offset + start, offset + end).split('\0')[0]
  for (let offset = 0; buffer[offset];) {
    const prefix = field(offset, 345, 500)
    const name = [prefix, field(offset, 0, 100)].filter(Boolean).join('/')
    const mode = parseInt(field(offset, 100, 108), 8)
    const size = parseInt(field(offset, 124, 136), 8)
    const text = buffer.toString('utf8', offset + 512, offset + 512 + size)
    entries.set(name, {mode, text})
    offset += 512 + Math.ceil(size / 512) * 512
  }
  return entries
}

const temp = mkdtempSync(join(tmpdir(), 'moonfin-vidaa-test-'))
try {
  const version = readVidaaVersion()
  const versionScript = fileURLToPath(new URL('./vidaa-version.mjs', import.meta.url))
  assert.equal(execFileSync(process.execPath, [versionScript], {encoding: 'utf8'}).trim(), version)
  const output = join(temp, 'output')
  mkdirSync(join(temp, 'dist', 'assets'), {recursive: true})
  const entry = '<script src="./assets/test.js"></script>'
  const versionFile = join(temp, 'dist', vidaaVersionFile)
  writeFileSync(join(temp, 'dist', 'index.html'), entry)
  writeFileSync(join(temp, 'dist', 'assets', 'test.js'), '// VIDAA build fixture\n')
  writeFileSync(versionFile, version + '\n')
  const args = [fileURLToPath(new URL('./package-vidaa.mjs', import.meta.url)),
    '--dist', join(temp, 'dist'), '--out', output]
  execFileSync(process.execPath, args)
  const [name] = readdirSync(output)
  assert.equal(name, `jellyfin-moonfin_${version}_all.ipk`)
  const ipk = readAr(readFileSync(join(output, name)))
  assert.equal(ipk.get('debian-binary').toString('ascii'), '2.0\n')
  const control = filesIn(ipk.get('control.tar.gz'))
  assert.ok(control.get('./control').text.split('\n').includes('Version: ' + version))
  for (const script of ['postinst', 'prerm']) {
    assert.equal(control.get(`./${script}`).mode, 0o755)
    assert.ok(control.get(`./${script}`).text.startsWith('#!/bin/sh\n'))
  }
  const data = filesIn(ipk.get('data.tar.gz'))
  assert.equal(data.get('./jellyfin-moonfin/www/index.html').text, entry)
  assert.equal(data.get('./jellyfin-moonfin/www/' + vidaaVersionFile).text.trim(), version)
  assert.ok(data.has('./jellyfin-moonfin/www/assets/test.js'))
  assert.ok([...data.keys()].every((path) => !path.includes('\\')))

  writeFileSync(versionFile, '0.0.0.1\n')
  const stale = spawnSync(process.execPath, args, {encoding: 'utf8'})
  assert.notEqual(stale.status, 0)
  assert.ok(stale.stderr.includes(`expected VIDAA Web build ${version}`))

  writeFileSync(versionFile, version + '\n')
  writeFileSync(join(temp, 'dist', 'index.html'), '<script>window.__moonfinBundle="legacy"</script>' + entry)
  const vidaapp = spawnSync(process.execPath, args, {encoding: 'utf8'})
  assert.notEqual(vidaapp.status, 0)
  assert.ok(vidaapp.stderr.includes('Cannot package the VidaApp entry for opkg'))
} finally {
  rmSync(temp, {recursive: true, force: true})
}
console.log('VIDAA opkg archive paths and modes ok')
