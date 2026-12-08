// Silo's own issue reporting: the status gate and the report body.
//   node --conditions=browser src/services/siloSeerrIssues.check.mjs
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
    return answer
  }
  return { seerr: createSiloSeerr({ call, baseUrl: 'http://silo/' }), calls }
}

const statusFor = (answer) => setup({ 'GET /api/v2/issues/status': answer }).seerr.issueStatus()
const on = { state: 'available', allowed: true, categories: ['video', 'audio', 'subtitles', 'metadata', 'version', 'other'], comments_supported: true, shared_with_tracker: true }
assert.deepEqual(await statusFor(on), { available: true, allowed: true, categories: on.categories, commentsSupported: true, sharedWithTracker: true, trackerCategories: [] })
// Silo can name the categories the tracker gets.
assert.deepEqual((await statusFor({ ...on, tracker_categories: ['video', 4, 'audio'] })).trackerCategories, ['video', 'audio'])

// Off, not allowed, no categories, no feature (404) or turned off (409): not allowed.
for (const answer of [{ ...on, state: 'disabled' }, { ...on, allowed: false }, { ...on, categories: [] }, refused(404), refused(409, 'capability_disabled')]) {
  assert.equal((await statusFor(answer)).allowed, false, JSON.stringify(answer))
}
// Anything else is the caller's to handle, and forgets the last answer so the Discover shortcut hides with the tab.
const routes = { 'GET /api/v2/issues/status': on }
const flaky = setup(routes).seerr
await flaky.issueStatus()
assert.equal(flaky.issuesShown(), true)
routes['GET /api/v2/issues/status'] = refused(500)
await assert.rejects(flaky.issueStatus(), (e) => e.status === 500)
assert.equal(flaky.issuesShown(), false)

// With requests off, issues that are on still open the Issues tab alone. That's decided only from a status Silo
// answered, and requests that are on never make it issues only.
const requestsOff = (issues) => setup({ 'GET /api/v2/requests/status': { requests_enabled: false }, 'GET /api/v2/issues/status': issues }).seerr.status()
assert.equal((await requestsOff(on)).issuesOnly, true)
assert.equal((await requestsOff({ ...on, allowed: false })).issuesOnly, false)
assert.equal((await requestsOff(refused(409, 'capability_disabled'))).issuesOnly, false)
assert.equal((await requestsOff(refused(500))).issuesOnly, false)
const requestsOn = await setup({
  'GET /api/v2/requests/status': { requests_enabled: true },
  'GET /api/v2/admin/requests/capabilities': refused(403),
  'GET /api/v2/account/me': { id: '7', username: 'viewer' },
  'GET /api/v2/issues/status': on,
}).seerr.status()
assert.deepEqual([requestsOn.authenticated, requestsOn.issuesOnly], [true, false])

// The report names the title by its library id, trims the text and leaves an empty one out.
const s = setup({ 'POST /api/v2/issues': { id: '9' } })
await s.seerr.reportIssue({ submissionId: 'abc-12345', kind: 'episode', contentId: 'ep-1', category: 'audio', description: '  out of sync  ' })
await s.seerr.reportIssue({ submissionId: 'abc-67890', kind: 'movie', contentId: 42, category: 'video', description: '   ' })
assert.deepEqual(s.calls.map((c) => [c.path, c.method, c.body]), [
  ['/api/v2/issues', 'POST', { submission_id: 'abc-12345', target: { kind: 'episode', content_id: 'ep-1' }, category: 'audio', description: 'out of sync' }],
  ['/api/v2/issues', 'POST', { submission_id: 'abc-67890', target: { kind: 'movie', content_id: '42' }, category: 'video' }],
])
console.log('siloSeerrIssues: ok')
