// The static server of the VIDAA package, run here against a folder laid out like the installed
// one: which build "/" redirects to, and what each kind of URL lets the browser keep.
//   node scripts/vidaa-serve.check.mjs
import assert from 'node:assert/strict'
import http from 'node:http'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const serveJs = fileURLToPath(new URL('../packaging/vidaa/serve.js', import.meta.url))
const home = mkdtempSync(join(tmpdir(), 'vidaa-serve-check-'))
const www = join(home, 'www')
mkdirSync(www)
copyFileSync(serveJs, join(home, 'serve.js'))
writeFileSync(join(home, 'package.json'), '{"type": "commonjs"}')
writeFileSync(join(www, 'index.html'), '<!doctype html>')
writeFileSync(join(www, 'main.js'), '1')
writeFileSync(join(www, 'icon-130.png'), 'png')

const freePort = () => new Promise((resolve) => {
  const probe = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = probe.address()
    probe.close(() => resolve(port))
  })
})
const start = (port, root = www) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [join(home, 'serve.js'), root, String(port)], { stdio: ['ignore', 'pipe', 'pipe'] })
  child.stdout.once('data', () => resolve(child))
  child.once('exit', (code) => reject(Object.assign(new Error(`serve.js exited ${code}`), { code })))
})
const get = (port, path) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path, agent: false }, (res) => {
    res.resume()
    resolve({ status: res.statusCode, location: res.headers.location, cache: res.headers['cache-control'] })
  }).on('error', reject)
})

const FOREVER = 'public, max-age=31536000, immutable'
const servers = []
try {
  // An installed package: the packager's build id names the build.
  writeFileSync(join(home, 'build-id'), '3.1.1-0123456789ab\n')
  const port = await freePort()
  servers.push(await start(port))
  assert.deepEqual(await get(port, '/'), { status: 302, location: '/b/3.1.1-0123456789ab/', cache: 'no-store' })
  assert.deepEqual(await get(port, '/b/3.1.1-0123456789ab/'), { status: 200, location: undefined, cache: FOREVER })
  assert.deepEqual(await get(port, '/b/3.1.1-0123456789ab/main.js'), { status: 200, location: undefined, cache: FOREVER })
  // The launcher's icon keeps its URL across builds, so it must not be kept for good.
  assert.deepEqual(await get(port, '/icon-130.png'), { status: 200, location: undefined, cache: 'no-cache' })
  assert.deepEqual(await get(port, '/main.js'), { status: 200, location: undefined, cache: 'no-cache' })
  // A page left open from an earlier build.
  assert.deepEqual(await get(port, '/b/3.1.0-aaaaaaaaaaaa/main.js'), { status: 410, location: undefined, cache: 'no-store' })
  assert.deepEqual(await get(port, '/b/3.1.1-0123456789ab/none.js'), { status: 404, location: undefined, cache: 'no-store' })
  assert.notEqual((await get(port, '/b/3.1.1-0123456789ab/%2e%2e/%2e%2e/build-id')).status, 200, 'nothing above www is served')

  // A second server on the same port ends with an error for whoever started it.
  await assert.rejects(start(port), { code: 1 })

  // The build id names the www beside the server and nothing else. A root from somewhere else, a
  // checkout's dist say, is served under the time the server started and is never kept for good,
  // even with the same index.html, changed at the same moment, as the packaged one.
  const dist = join(home, 'dist')
  mkdirSync(dist)
  copyFileSync(join(www, 'index.html'), join(dist, 'index.html'))
  const then = statSync(join(www, 'index.html')).mtime
  utimesSync(join(dist, 'index.html'), then, then)
  writeFileSync(join(dist, 'main.js'), '2')
  const unnamed = async (root) => {
    const before = Date.now()
    const other = await freePort()
    servers.push(await start(other, root))
    const { location } = await get(other, '/')
    const [, started] = /^\/b\/(\d+)\/$/.exec(location) || []
    assert.ok(Number(started) >= before && Number(started) <= Date.now(), `${location} names the start time`)
    assert.equal((await get(other, location)).cache, 'no-cache')
    assert.equal((await get(other, `${location}main.js`)).cache, 'no-cache')
  }
  await unnamed(dist)

  // So is the packaged www when the id beside it is missing, or would not sit in a URL.
  for (const write of [() => rmSync(join(home, 'build-id')), () => writeFileSync(join(home, 'build-id'), '../x\n')]) {
    write()
    await unnamed(www)
  }
} finally {
  for (const child of servers) child.kill()
  rmSync(home, { recursive: true, force: true })
}
console.log('vidaa serve ok')
