// Silo's issues on the Issues tab: a viewer's own reports, the admin's queue, and what each can change.
//   node --conditions=browser src/services/siloSeerrIssueList.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { createSiloSeerr } = await import('./siloSeerr.js')

const refused = (status, code) => Object.assign(new Error('no'), { status, code })
const setup = (routes) => {
  const calls = []
  const call = async (path, options = {}) => {
    calls.push({ path, ...options })
    const answer = routes[`${options.method || 'GET'} ${path}`]
    if (answer instanceof Error) throw answer
    return typeof answer === 'function' ? answer(options) : answer
  }
  // The library read that teaches the app a title's signed poster address.
  const library = () => ({ getItems: async ({ Ids }) => {
    calls.push({ path: 'library', ids: Ids })
    return { Items: Ids.split(',').map((Id) => ({ Id })) }
  } })
  return { seerr: createSiloSeerr({ call, library, baseUrl: 'http://silo/' }), calls }
}
const status = (over = {}) => ({ state: 'available', allowed: true, categories: ['video', 'other'], comments_supported: true, shared_with_tracker: false, ...over })
const report = (id, st, over = {}) => ({
  id, status: st, category: 'metadata', description: 'Wrong poster', created_at: `2026-12-0${id}T10:00:00Z`,
  target: { kind: 'episode', content_id: `ep-${id}`, series_id: 'show-1', season_number: 2, episode_number: 5, title: 'Show' }, ...over,
})

// A viewer's own reports. The Resolved filter keeps resolved and dismissed ones.
{
  const { seerr, calls } = setup({
    'GET /api/v2/admin/requests/capabilities': refused(403),
    'GET /api/v2/account/me': { id: '7', username: 'viewer' },
    'GET /api/v2/issues/status': status({ comments_supported: false }),
    'GET /api/v2/issues': { items: [report('1', 'open'), report('2', 'resolved'), report('3', 'dismissed', { comments_shared_with_tracker: true })], page: {} },
  })
  const user = await seerr.request('/auth/me')
  assert.equal(user.permissions & 2097152, 2097152, 'view issues')
  assert.equal(user.permissions & (1048576 | 4194304), 0, 'no manage or create bit')
  const page = await seerr.request('/issue?take=20&skip=0&filter=resolved')
  assert.deepEqual(calls.filter((c) => c.path === 'library').map((c) => c.ids), ['show-1'], 'one read for the series poster both share')
  assert.deepEqual(page.results.map((i) => [i.status, i.dismissed]), [[2, false], [2, true]])
  const it = page.results[1]
  assert.equal(it.siloScope, 'report')
  assert.equal(it.issueType, 4, "metadata is Seerr's Other")
  assert.equal(it.category, 'metadata')
  assert.deepEqual([it.problemSeason, it.problemEpisode], [2, 5])
  assert.equal(it.media.name, 'Show')
  assert.equal(it.media.jellyfinMediaId, 'ep-3')
  assert.equal(it.createdBy.id, 7)
  assert.deepEqual(it.comments.map((c) => [c.message, c.user.id]), [['Wrong poster', 7]])
  assert.equal(it.commentsClosed, true, 'comments off in status')
  assert.equal(it.commentsSharedWithTracker, true)
  assert.equal(seerr.issuesShown(), true)
  await seerr.request('/issue?take=20&skip=0&filter=open')
  assert.deepEqual(calls.filter((c) => c.path === '/api/v2/issues').at(-1).query, { status: 'open', limit: 50, cursor: null })
}

// Thread, comment (the tracker disclosure only when the viewer was told), resolve, reopen and withdraw.
{
  const one = report('3', 'dismissed', { comments_shared_with_tracker: true, activity: [
    { kind: 'comment', author: 'admin', author_name: 'Admin Ann', body: 'Fixed the art', created_at: '2026-12-04T00:00:00Z' },
    { kind: 'comment', author: 'system', body: 'Synced', created_at: '2026-12-04T01:00:00Z' },
    { kind: 'status', author: 'admin', status_to: 'dismissed', created_at: '2026-12-04T02:00:00Z' },
  ] })
  const { seerr, calls } = setup({
    'GET /api/v2/admin/requests/capabilities': refused(403),
    'GET /api/v2/issues/status': status(),
    'GET /api/v2/issues': { items: [report('3', 'dismissed', { comments_shared_with_tracker: true }), report('4', 'open')] },
    'GET /api/v2/issues/3': one,
    'POST /api/v2/issues/3/comments': {},
    'POST /api/v2/issues/4/comments': {},
    'GET /api/v2/issues/4': report('4', 'open'),
    'POST /api/v2/issues/3/reopen': report('3', 'open'),
    'DELETE /api/v2/issues/3': refused(404),
  })
  const [k3, k4] = (await seerr.request('/issue?take=20&skip=0&filter=all')).results.map((i) => i.id)
  let it = await seerr.request(`/issue/${k3}`)
  assert.deepEqual(it.comments.map((c) => [c.message, c.user.displayName ?? null]), [['Wrong poster', null], ['Fixed the art', 'Admin Ann'], ['Synced', null]])
  await seerr.request(`/issue/${k3}/comment`, { method: 'POST', body: { message: 'Thanks' } })
  assert.deepEqual(calls.find((c) => c.path === '/api/v2/issues/3/comments').body, { body: 'Thanks', tracker_disclosure_shown: true })
  await seerr.request(`/issue/${k4}/comment`, { method: 'POST', body: { message: 'Still' } })
  assert.deepEqual(calls.find((c) => c.path === '/api/v2/issues/4/comments').body, { body: 'Still' }, 'no disclosure field when not shared')
  it = await seerr.request(`/issue/${k3}/open`, { method: 'POST' })
  assert.equal(it.status, 1)
  assert.deepEqual(await seerr.request(`/issue/${k3}`, { method: 'DELETE' }), {}, 'already gone is gone')
}

// The admin: the queue with every report, counts, replies, and status changes and deletes under the issue's etag.
{
  const queued = {
    id: '9', status: 'open', category: 'audio', etag: 'v1', report_count: 3, created_at: '2026-12-01T00:00:00Z',
    target: { kind: 'movie', content_id: 'm-1', title: 'Film' },
    reports: [
      { user_id: '7', reporter_name: 'viewer', description: 'Out of sync', created_at: '2026-12-01T00:00:00Z' },
      { user_id: '8', reporter_name: 'other', description: '', created_at: '2026-12-02T00:00:00Z' },
    ],
    activity: [{ kind: 'comment', author: 'admin', author_name: 'Admin Ann', body: 'Looking', created_at: '2026-12-01T12:00:00Z' }],
  }
  // Silo's admin list carries no reports or activity. The issue's own read does.
  const { reports: _r, activity: _a, ...listed } = queued
  let patches = 0
  let deletes = 0
  let patchRefusal = 412
  let statusNow = 'open'
  const { seerr, calls } = setup({
    'GET /api/v2/admin/requests/capabilities': {},
    'GET /api/v2/account/me': { id: '1', username: 'admin' },
    'GET /api/v2/issues/status': status({ allowed: false }),
    'GET /api/v2/admin/issues': { items: [listed] },
    'GET /api/v2/admin/issues/counts': { open: 4, resolved: 2, dismissed: 1 },
    'GET /api/v2/admin/issues/9': () => ({ ...queued, status: statusNow, etag: patches ? 'v2' : 'v1' }),
    'POST /api/v2/admin/issues/9/replies': {},
    'PATCH /api/v2/admin/issues/9': () => {
      patches++
      throw refused(patchRefusal)
    },
    'DELETE /api/v2/admin/issues/9': (o) => {
      // A comment since the last read made the etag stale once.
      if (++deletes === 1 && o.headers['If-Match'] === 'v1') throw refused(412)
      return null
    },
  })
  const admin = await seerr.request('/auth/me')
  assert.equal(admin.permissions & (1048576 | 2097152), 1048576 | 2097152, 'manage and view issues')
  assert.equal(admin.permissions & 4194304, 0, "never Seerr's create bit")
  assert.deepEqual(await seerr.request('/issue/count'), { total: 7, open: 4, closed: 3 })
  const it = (await seerr.request('/issue?take=20&skip=0&filter=open')).results[0]
  assert.equal(calls.find((c) => c.path === '/api/v2/admin/issues').query.status, 'open')
  assert.equal(it.siloScope, 'issue')
  assert.equal(it.reportCount, 3)
  assert.equal(it.createdBy, null, 'the list names no reporter')
  const thread = await seerr.request(`/issue/${it.id}`)
  assert.deepEqual(thread.createdBy, { id: 7, displayName: 'viewer' })
  assert.deepEqual(thread.comments.map((c) => c.message), ['Out of sync', 'Looking'], 'reports and replies by time, empty reports left out')
  assert.equal(it.commentsClosed, false)
  // The poster lookup asked the library for the title. siloImageUrl only answers once an item read has recorded the
  // address, which this stub doesn't do, so only the ask is checked.
  assert.deepEqual(calls.filter((c) => c.path === 'library').map((c) => c.ids), ['m-1'])
  await seerr.request(`/issue/${it.id}/comment`, { method: 'POST', body: { message: 'On it' } })
  assert.deepEqual(calls.find((c) => c.path === '/api/v2/admin/issues/9/replies').body, { body: 'On it' })
  // A stale etag (412) is read again and tried once more. Refused again, the change fails so the screen can say so.
  await assert.rejects(seerr.request(`/issue/${it.id}/resolved`, { method: 'POST' }), (e) => e.status === 412)
  const tries = calls.filter((c) => c.method === 'PATCH')
  assert.deepEqual(tries.map((c) => [c.body.status, c.headers['If-Match']]), [['resolved', 'v1'], ['resolved', 'v2']])
  // Silo refuses a change the issue already has (409), like one another admin made. That's done, not a failure.
  patchRefusal = 409
  statusNow = 'resolved'
  const after = await seerr.request(`/issue/${it.id}/resolved`, { method: 'POST' })
  assert.deepEqual([after.id, after.status], [it.id, 2])
  await assert.rejects(seerr.request(`/issue/${it.id}/open`, { method: 'POST' }), (e) => e.status === 409, 'a 409 without the change still fails')
  await seerr.request(`/issue/${it.id}`, { method: 'DELETE' })
  assert.deepEqual(calls.filter((c) => c.method === 'DELETE').map((c) => c.headers['If-Match']), ['v2'], 'the etag from the last read')
  // Seerr's create never reaches the list on Silo.
  await assert.rejects(seerr.request('/issue', { method: 'POST', body: { message: 'x' } }))
}

// A viewer Silo doesn't allow to report gets no tab, and a report on a title that's gone can only be withdrawn.
const notAllowed = setup({
  'GET /api/v2/admin/requests/capabilities': refused(403),
  'GET /api/v2/account/me': { id: '7' },
  'GET /api/v2/issues/status': status({ allowed: false }),
}).seerr
assert.equal((await notAllowed.request('/auth/me')).permissions & 2097152, 0)
const gone = setup({
  'GET /api/v2/admin/requests/capabilities': refused(403),
  'GET /api/v2/issues/status': status(),
  'GET /api/v2/issues': { items: [{ ...report('5', 'open'), receipt: true, target: { kind: 'movie', content_id: '' } }] },
}).seerr
assert.equal((await gone.request('/issue?take=20&skip=0')).results[0].receipt, true)

// Issues off: no bits, no shortcut, and a list that answers 409 reads as empty.
const off = setup({
  'GET /api/v2/admin/requests/capabilities': refused(403),
  'GET /api/v2/account/me': { id: '7' },
  'GET /api/v2/issues/status': status({ state: 'disabled' }),
}).seerr
assert.equal((await off.request('/auth/me')).permissions & (1048576 | 2097152), 0)
assert.equal(off.issuesShown(), false)
assert.deepEqual((await off.request('/issue?take=20&skip=0')).results, [])
let flips = 0
const turnedOff = setup({
  'GET /api/v2/admin/requests/capabilities': refused(403),
  'GET /api/v2/issues/status': () => status(),
  'GET /api/v2/issues': () => {
    flips++
    throw refused(409, 'capability_disabled')
  },
}).seerr
assert.deepEqual((await turnedOff.request('/issue?take=20&skip=0')).results, [])
assert.equal(flips, 1)
assert.equal(turnedOff.issuesShown(), false)
// A status read that fails is the list's error, not an empty list.
const failing = setup({ 'GET /api/v2/admin/requests/capabilities': refused(403), 'GET /api/v2/issues/status': refused(503) }).seerr
await assert.rejects(failing.request('/issue?take=20&skip=0'), (e) => e.status === 503)
console.log('siloSeerrIssueList: ok')
