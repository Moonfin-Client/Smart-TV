// Self-check for the physical Enter hold tracker: node src/app/enterKey.check.mjs
import assert from 'node:assert/strict'
import { ENTER_REPEAT_DELAY_MS, createEnterKey } from './enterKey.js'

let t = 0
let key = createEnterKey(() => t)

key.down({ repeat: false })
assert.equal(key.isHeld(), true)
assert.equal(key.isRepeat(), false, 'first press is fresh')
t = 500
key.down({})
assert.equal(key.isRepeat(), true, 'an unflagged repeat at 500 ms is a repeat')
t = 550
key.down({})
assert.equal(key.isRepeat(), true)
t = 1050
key.down({})
assert.equal(key.isRepeat(), true, 'continuous repeats stay repeats past the initial delay')
key.up()
assert.equal(key.isHeld(), false)
assert.equal(key.isRepeat(), false)
t = 1100
key.down({})
assert.equal(key.isRepeat(), false, 'a press after release is fresh')
key.up()

key = createEnterKey(() => t)
t = 0
key.down({})
t = ENTER_REPEAT_DELAY_MS + 1
key.down({})
assert.equal(key.isRepeat(), false, 'a lost key-up recovers after the repeat delay')
key.up()

key = createEnterKey(() => 0)
key.down({ repeat: true })
assert.equal(key.isRepeat(), true, 'the browser repeat flag marks a repeat')
key.up()

t = 0
key = createEnterKey(() => t)
key.down({})
t = 500
key.down({})
assert.equal(key.isRepeat(), true)
key.synthetic()
assert.equal(key.isRepeat(), false, 'a synthetic Enter is fresh')
assert.equal(key.isHeld(), true, 'and leaves the physical hold state alone')
t = 550
key.down({})
assert.equal(key.isRepeat(), true, 'later physical repeats are still repeats')
key.up()
key.up()
assert.equal(key.isHeld(), false, 'a second key-up is harmless')

key.down({})
key.reset()
assert.equal(key.isHeld(), false)
assert.equal(key.isRepeat(), false)
console.log('enterKey ok')
