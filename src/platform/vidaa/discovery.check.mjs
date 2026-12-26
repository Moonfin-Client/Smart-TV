import assert from 'node:assert/strict'
import { setImmediate as flush } from 'node:timers/promises'
import { advertisedHttps, checkDiscoveredAddress, discoverVidaaServers } from './discovery.js'
import { discoveryLabels } from '../../ui/components/account/discoveryReport.js'

const name = 'Living room'
const info = { ProductName: 'Jellyfin Server', Id: 'home', ServerName: name, Version: '10.11.0' }
const answer = (value = info) => ({ status: 200, text: async () => JSON.stringify(value) })
const hung = new Promise(() => {})
const timer = globalThis.setTimeout
const clear = globalThis.clearTimeout
const previousWindow = globalThis.window
const clock = new Map()
const begin = (respond, abort = AbortController, settings = {}) => {
  const calls = []
  const found = []
  const reports = []
  let done = 0
  globalThis.window = {
    AbortController: abort,
    fetch(url, options) {
      calls.push({ url, options })
      return respond(calls.length, url)
    },
  }
  const cancel = discoverVidaaServers({
    onFound: (server) => found.push(server),
    onDone: () => { done++ },
    onReport: (report) => reports.push(report),
    searchLan: false,
    ...settings,
  })
  assert.deepEqual(calls.map(c => c.url), [
    'http://jellyfin.local:8096/System/Info/Public',
  ])
  for (const { options } of calls) {
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    assert.equal(options.referrerPolicy, 'no-referrer')
    assert.equal(options.cache, 'no-store')
    assert.equal(options.headers, undefined)
  }
  return { calls, found, cancel, reports, get final() { return reports.at(-1) }, get done() { return done } }
}
const expire = (expected = 2000) => {
  assert.equal(clock.size, 1)
  const [fn, ms] = [...clock][0]
  assert.equal(ms, expected)
  fn()
  assert.equal(clock.size, 0)
}
try {
  globalThis.setTimeout = (fn, ms) => { clock.set(fn, ms); return fn }
  globalThis.clearTimeout = (fn) => clock.delete(fn)
  const both = begin(() => answer())
  await flush()
  assert.equal(both.done, 1)
  assert.equal(both.found.length, 1)
  assert.equal(both.final.deadline, 2000)
  assert.deepEqual(both.reports[0].rows.map(r => r.result), ['waiting'])
  assert.deepEqual(both.final.rows.map(r => r.result), ['found'])
  for (const row of both.final.rows) {
    assert.deepEqual(Object.keys(row).sort(), ['ms', 'port', 'result', 'status'])
    assert.equal(row.status, 200)
    assert(Number.isFinite(row.ms) && row.ms >= 0)
  }
  assert(!JSON.stringify(both.reports).includes(name))
  assert(!JSON.stringify(both.reports).includes(info.Id))
  assert.equal(clock.size, 0)
  both.cancel()
  assert.equal(both.done, 1)

  const domain = 'https://media.example.org'
  assert.equal(advertisedHttps('HTTPS://Media.Example.Org:443/'), domain)
  assert.equal(advertisedHttps(domain + ':8920/base-path/'), domain + ':8920/base-path')
  for (const bad of [null, 42, [], {}, '', 'http://media.example.org', 'https://10.0.0.1',
    'https://[::1]', 'https://localhost', 'https://x.localhost', 'https://user:pass@example.org',
    'https://@example.org', 'https://-bad.example.org', 'https://a..org', 'https://example.org:0',
    domain + '?api_key=x', domain + '/#key', domain + '/%2e', domain + '/a/../b', domain + '/.',
    domain + '/web', domain + '/sub/Web/index.html/', domain + '//x', domain + '/a\nb',
    domain + '/'.padEnd(130, 'x')]) {
    assert.equal(advertisedHttps(bad), '')
  }
  const named = begin(() => answer({ ...info, LocalAddress: domain + '/' }))
  await flush()
  assert.equal(named.calls.length, 1)
  assert.equal(named.found[0].address, 'http://jellyfin.local:8096')
  assert.equal(named.found[0].published, domain)
  assert(!JSON.stringify(named.reports).includes(domain))
  assert.equal((await checkDiscoveredAddress(domain)).Id, info.Id)
  const selected = named.calls.at(-1)
  assert.equal(selected.url, domain + '/System/Info/Public')
  assert.equal(selected.options.credentials, 'omit')
  assert.equal(selected.options.redirect, 'error')
  assert.equal(selected.options.headers, undefined)
  window.fetch = () => ({ ...answer(), redirected: true })
  assert.equal(await checkDiscoveredAddress(domain), null)
  window.fetch = () => hung
  const pending = checkDiscoveredAddress(domain)
  assert.equal(clock.size, 1)
  const [[trigger, limit]] = clock
  assert.equal(limit, 5000)
  trigger()
  assert.equal(await pending, null)
  assert.equal(clock.size, 0)

  let late
  const body = new Promise(resolve => { late = resolve })
  const partial = begin(() => ({ status: 200, text: () => body }))
  await flush()
  assert.equal(partial.done, 0)
  assert.deepEqual(partial.found, [])
  expire()
  assert(partial.calls.every(c => c.options.signal.aborted))
  late(JSON.stringify({ ...info, Id: 'late' }))
  await flush()
  assert.equal(partial.done, 1)
  assert.equal(partial.found.length, 0)
  assert.deepEqual(partial.final.rows.map(r => r.result), ['bodyTimeout'])

  const stalled = begin(() => hung, null)
  expire()
  assert.equal(stalled.done, 1)
  assert.equal(stalled.found.length, 0)
  assert.deepEqual(stalled.final.rows.map(r => r.result), ['timeout'])
  const retry = begin(() => hung, null, { extended: true })
  expire(5000)
  assert.equal(retry.done, 1)
  assert.equal(retry.final.deadline, 5000)
  assert.match(discoveryLabels().message(retry.final), /limit 5 s/)
  const mixed = begin(() => Promise.reject(new Error('secret-url')))
  await flush()
  assert.deepEqual(mixed.final.rows.map(r => r.result), ['network'])
  assert(!JSON.stringify(mixed.reports).includes('secret-url'))
  const failed = begin(() => ({ status: 503 }))
  await flush()
  assert.match(discoveryLabels().message(failed.final), /HTTP 503/)
  const saved = begin(() => answer(), null, { onFound: () => false })
  await flush()
  assert.deepEqual(saved.final.rows.map(r => r.result), ['saved'])
  const broken = begin(() => ({ status: 200, text: () => Promise.reject(new Error('secret-body')) }))
  await flush()
  assert.deepEqual(broken.final.rows.map(r => r.result), ['readError'])
  assert(!JSON.stringify(broken.reports).includes('secret-body'))
  const canceled = begin(() => answer())
  canceled.cancel()
  canceled.cancel()
  await flush()
  assert.equal(canceled.done, 0)
  assert.equal(canceled.found.length, 0)
  assert.equal(canceled.reports.length, 1)
  assert(canceled.calls.every(c => c.options.signal.aborted))
  assert.equal(clock.size, 0)

  for (const invalid of [
    () => { throw new Error('network unavailable') },
    () => Promise.reject(new Error('no mDNS')),
    () => ({ ...answer(), status: 404 }),
    () => ({ ...answer(), redirected: true }),
    () => ({ ...answer(), url: 'https://other.invalid' }),
    () => ({ status: 200, text: async () => '<html>' }),
    () => answer({ ...info, ProductName: 'Other' }),
    () => answer({ ...info, Id: 'bad/id' }),
    () => answer({ ...info, ServerName: 'x'.repeat(17000) }),
  ]) {
    const empty = begin(invalid)
    await flush()
    assert.equal(empty.done, 1)
    assert.equal(empty.found.length, 0)
    assert.equal(clock.size, 0)
  }
  const cleaned = begin(() => answer({ ...info, ServerName: '\u202ex\u0000y' }))
  await flush()
  assert.equal(cleaned.found[0].name, 'xy')
  // Simulate a TV with only an ICE host candidate. Never touch the real LAN.
  const prefix = '10.77.66.'
  const results = []
  const events = []
  const urls = new Set()
  let live = 0, peak = 0, closed = 0, ended = 0
  const failures = []
  globalThis.window = {
    AbortController, Hisense_GetIPAddress: () => 'unknown',
    RTCPeerConnection: class {
      constructor(config) { assert.deepEqual(config.iceServers, []) }
      createDataChannel() {}
      async createOffer() { return {} }
      async setLocalDescription() {
        for (const host of ['203.0.113.8', 'hidden.local', prefix + '17']) {
          this.onicecandidate({ candidate: { candidate: 'candidate:123 1 udp 100 ' + host + ' 2222 typ host' } })
        }
      }
      close() { closed++ }
    },
    fetch(url, opt) {
      if (url.includes('jellyfin.local')) return Promise.reject(new Error('DNS unavailable'))
      if (opt.credentials !== 'omit' || opt.redirect !== 'error' || opt.headers || opt.referrerPolicy !== 'no-referrer') failures.push(url)
      live++
      peak = Math.max(peak, live)
      opt.signal.addEventListener('abort', () => { live-- })
      urls.add(url)
      const { hostname, port } = new URL(url)
      if ((hostname === prefix + '122' || hostname === prefix + '123') && port === '8096') return answer({ ...info, LocalAddress: domain })
      if (hostname === prefix + '254') return answer({ ...info, Id: 'end', ServerName: 'Second' })
      if (hostname === prefix + '23') return { ...answer(), redirected: true }
      if (hostname === prefix + '24') return answer({ ...info, Id: 'bad/id' })
      if (hostname === prefix + '25') return answer({ ...info, ProductName: 'Web Server' })
      if (hostname === prefix + '26') return { ...answer(), url: 'https://other.invalid' }
      return { status: 404 }
    }
  }
  const run = () => discoverVidaaServers({
    onFound: f => results.push(f), onReport: e => events.push(e), onDone: () => { ended++ }
  })
  run()
  await flush()
  assert.equal(ended, 1)
  assert.equal(closed, 1)
  assert.equal(live, 0)
  assert(peak <= 20)
  assert.deepEqual(failures, [])
  assert.equal(urls.size, 253)
  for (let last = 1; last < 255; last++) {
    if (last === 17) continue
    assert(urls.has('http://' + prefix + last + ':8096/System/Info/Public'))
  }
  assert.equal(results.length, 2)
  assert.equal(results[0].address, 'http://' + prefix + '122:8096')
  assert.equal(results[0].published, domain)
  assert(!JSON.stringify(events).includes(domain))
  assert.equal(results[1].id, 'end')
  assert.equal(events.at(-1).lan.matches, 2)
  assert.equal(events.at(-1).lan.state, 'complete')
  assert(!JSON.stringify(events).includes(prefix))
  assert(!JSON.stringify(events).includes(name))
  assert.equal(clock.size, 0)
  const busy = window.fetch
  window.fetch = (url, opts) => { busy(url, opts)?.catch?.(() => {}); return hung }
  const stop = run()
  await flush()
  assert.equal(live, 20)
  stop()
  await flush()
  assert.equal(live, 0)
  assert.equal(clock.size, 0)
  assert.equal(ended, 1)
  window.fetch = () => ({ status: 404 })
  window.RTCPeerConnection = class { createOffer() { return hung } createDataChannel() {} close() { closed++ } }
  run()
  await flush()
  expire(1000)
  assert.equal(events.at(-1).lan.state, 'unavailable')
  assert.equal(ended, 2)
  console.log('VIDAA discovery passed')
} finally {
  globalThis.setTimeout = timer
  globalThis.clearTimeout = clear
  if (previousWindow === undefined) delete globalThis.window
  else globalThis.window = previousWindow
}
