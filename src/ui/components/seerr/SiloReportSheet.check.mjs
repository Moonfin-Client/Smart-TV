// Silo's Report Issue form.
//   node --conditions=browser src/ui/components/seerr/SiloReportSheet.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
})
const { SILO_ISSUE_MAX, newSubmissionId, siloCategoryLabel, siloReportError, siloReportSheet } = await import('./SeerrDialogModels.js')

const silo = { kind: 'movie', contentId: 'm1', categories: ['video', 'metadata', 'other', 'future'], sharedWithTracker: false }
const sheet = (over) => siloReportSheet({ g: { silo, category: 'video', message: '', submitting: false, editing: false, error: null, ...over } })

let s = sheet()
assert.deepEqual(s.types.map((t) => [t.id, t.label, t.selected]), [
  ['type:video', 'Video', true], ['type:metadata', 'Details or artwork', false], ['type:other', 'Other', false], ['type:future', 'Other', false],
])
assert.equal(s.seasonRow, null, 'no season or episode pickers')
assert.equal(s.canSend, true, 'text is optional outside Other')
assert.equal(s.fieldLabel, 'Details (optional)')
assert.equal(s.hint, null)
assert.equal(s.notice, 'Only you and the admins can see your report.')

s = sheet({ category: 'other' })
assert.equal(s.canSend, false, 'Other needs text')
assert.equal(s.hint, 'Describe the issue to report it under Other.')
assert.equal(s.hintIsError, false)
assert.equal(sheet({ category: 'other', message: '  ' }).canSend, false, 'blank text is none')
assert.equal(sheet({ category: 'other', message: 'Wrong film' }).canSend, true)
assert.equal(sheet({ submitting: true }).canSend, false)

// The cap counts characters: an emoji is one, not two UTF-16 units.
assert.equal(sheet({ message: '\u{1F600}'.repeat(SILO_ISSUE_MAX) }).canSend, true)
s = sheet({ message: 'x'.repeat(SILO_ISSUE_MAX + 1) })
assert.equal(s.canSend, false)
assert.equal(s.hint, 'Keep it under 2000 characters.')
assert.equal(s.hintIsError, true)

// Silo's answer shows until the text or category changes.
s = sheet({ error: 'Nope' })
assert.equal(s.hint, 'Nope')
assert.equal(s.hintIsError, true)

assert.match(sheet({ silo: { ...silo, sharedWithTracker: true } }).notice, /issue tracker/)
// With tracker categories, the notice follows the category picked.
const tracked = { ...silo, sharedWithTracker: true, trackerCategories: ['metadata'] }
assert.match(sheet({ silo: tracked, category: 'metadata' }).notice, /issue tracker/)
assert.equal(sheet({ silo: tracked, category: 'video' }).notice, 'Only you and the admins can see your report.')
assert.equal(sheet({ silo: { ...tracked, sharedWithTracker: false }, category: 'metadata' }).notice, 'Only you and the admins can see your report.')
assert.equal(siloCategoryLabel('version'), 'Wrong version or edition')

const err = (status, extra = {}) => Object.assign(new Error('x'), { status, ...extra })
assert.equal(siloReportError(err(404)), "This title isn't available to you anymore.")
assert.equal(siloReportError(err(409, { code: 'capability_disabled' })), 'Issues are turned off on this server.')
assert.equal(siloReportError(err(429, { retryAfter: '60' })), "You can't report more issues right now. Try again later.")
assert.equal(siloReportError(err(429)), 'You have too many open issues. You can report more once some are resolved.')
assert.equal(siloReportError(err(409)), "Couldn't report this issue. Try again.")
assert.equal(siloReportError(new Error('offline')), "Couldn't report this issue. Try again.")
// Other refusals show what Silo said.
assert.equal(siloReportError(err(409, { problem: {}, message: 'Another open issue covers this title.' })), 'Another open issue covers this title.')

// Submission ids are v4 UUIDs, also where crypto.randomUUID is missing.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
assert.match(newSubmissionId(), UUID)
const saved = globalThis.crypto.randomUUID
globalThis.crypto.randomUUID = undefined
try {
  const a = newSubmissionId()
  assert.match(a, UUID)
  assert.notEqual(a, newSubmissionId())
} finally {
  globalThis.crypto.randomUUID = saved
}
console.log('SiloReportSheet: ok')
