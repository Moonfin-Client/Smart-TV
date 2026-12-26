// The opkg hooks with in-memory registries. No TV, processes or listening socket.
//   node scripts/vidaa-package.check.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { posix as path } from 'node:path'
import { runInNewContext } from 'node:vm'

const source = name => readFileSync(new URL('../packaging/vidaa/' + name, import.meta.url), 'utf8')
const app = { Id: 'jellyfin-moonfin', RunTimes: 12, StoreType: 'hisense' }
const service = { id: 'jellyfind', autoStart: true, isKeepAlive: true }
const apps = { AppInfo: [app, { Id: 'other' }] }
const services = [service, { id: 'other' }]

for (const fail of ['Appinfo.json', 'serviceList.json', 'directory', null]) {
  const registry = { 'Appinfo.json': JSON.stringify(apps), 'serviceList.json': JSON.stringify(services) }
  const files = new Set(['index.js', 'package.json'])
  let stopped = false
  const fs = {
    readFileSync: file => registry[path.basename(file)],
    existsSync: file => files.has(path.basename(file)),
    statSync: () => ({ uid: 1, gid: 1 }),
    chownSync() {},
    copyFileSync: (from, to) => files.add(path.basename(to)),
    rmSync() {
      files.delete('index.js')
      if (fail === 'directory') throw new Error(fail)
      files.clear()
    },
  }
  const uninstall = runInNewContext(source('setup.js') + `
    stopServer = () => mark(true)
    clearStopped = () => mark(false)
    writeAtomic = write
    uninstall
  `, {
    module: {}, require: name => ({ fs, path, http: {}, child_process: {} })[name],
    mark: value => { stopped = value },
    write(file, text) {
      const key = path.basename(file)
      if (key === fail) throw new Error(fail)
      registry[key] = text
    },
  })
  if (fail) assert.throws(uninstall, { message: fail })
  else uninstall()
  assert.equal(stopped, !fail)
  assert.deepEqual(JSON.parse(registry['Appinfo.json']), fail ? apps : { AppInfo: [{ Id: 'other' }] })
  assert.deepEqual(JSON.parse(registry['serviceList.json']), fail ? services : [{ id: 'other' }])
  assert.deepEqual([...files].sort(), fail ? ['index.js', 'package.json'] : [])
}

let handle
const http = { createServer(fn) { handle = fn; return { on() {}, listen() {} } } }
runInNewContext(source('serve.js'), {
  URL, __dirname: '/app', process: { argv: [] },
  require: name => ({ fs: { realpathSync: file => file, readFileSync: () => 'current' }, http, path })[name],
})
for (const [url, expected] of [['/', 302], ['/b/old/', 410], ['/%', 400], ['/b/current/%00', 400]]) {
  let status
  handle({ url }, { writeHead(code) { status = code }, end() {} })
  assert.equal(status, expected)
}

// The boot service only restores a tile once its own build is available.
let marker, ready = false, restored = 0
const setup = {
  async waitForBuild() { if (!ready) throw new Error('different build') },
  ensureAppEntry() { restored++ },
}
const boot = runInNewContext(source('service/index.js') + '\n;({ mayStart, ensureAppEntry })', {
  module: {}, exports: {},
  require(name) {
    if (name === 'fs') return {
      existsSync: () => true,
      lstatSync: () => marker,
      appendFileSync() {},
    }
    if (name.endsWith('/setup.js')) return setup
    return { BaseService: class {} }
  },
})
marker = { uid: 0, isFile: () => true, nlink: 1, size: 0 }
assert.equal(boot.mayStart(), false)
ready = true
await boot.ensureAppEntry()
assert.equal(restored, 0)
marker = { ...marker, uid: 314 }
assert.equal(boot.mayStart(), true)
ready = false
await boot.ensureAppEntry()
assert.equal(restored, 0)
ready = true
await boot.ensureAppEntry()
assert.equal(restored, 1)
console.log('vidaa package ok')
