// The setup wizard's steps: the bar style question comes with the navbar question, drops out for a bar whose style
// is already set, and a rerun asks it whatever is stored.
//   node --conditions=browser src/utils/setupWizardGate.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (/services\/storage$/.test(spec)) return { url: 'data:text/javascript,export const getFromStorage = () => null, saveToStorage = () => null', shortCircuit: true }
    return next(spec, ctx)
  },
})
const { answeredNavbarStyles, beginRerun, noteAnsweredSettings, remainingSteps, visibleSteps } = await import('./setupWizardGate.js')
const ALL = ['navbar', 'navbarStyle', 'mediaBar', 'homeRows', 'detailStyle', 'tour']

assert.deepEqual(remainingSteps(), ALL)
assert.deepEqual(answeredNavbarStyles(), [])

// Only the sidebar's style came over, so the step shows for the top bar and not for the sidebar.
noteAnsweredSettings(['sidebarStyle'])
assert.deepEqual(answeredNavbarStyles(), ['left'])
assert.deepEqual(visibleSteps(ALL, 'top', ['left']), ALL)
assert.deepEqual(visibleSteps(ALL, 'left', ['left']), ['navbar', 'mediaBar', 'homeRows', 'detailStyle', 'tour'])

// With the navbar answered the style question goes too, though the top bar's style isn't set.
noteAnsweredSettings(['navbarPosition', 'featuredBarStyle'])
assert.deepEqual(remainingSteps(), ['homeRows', 'detailStyle', 'tour'])

beginRerun()
assert.deepEqual(remainingSteps(), ALL)
assert.deepEqual(answeredNavbarStyles(), [])

console.log('setupWizardGate ok')
