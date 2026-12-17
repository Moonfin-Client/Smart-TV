// node --conditions=browser src/ui/fx.check.mjs
// An ease is replaced by the next one on its prop, and a plain write stops it.
import assert from 'node:assert/strict'
import { ElementNode } from '@solidtv/solid'
import { CoreNode } from '../../node_modules/@solidtv/renderer/dist/src/core/CoreNode.js'
import { ease } from './fx.js'

const running = new Set()
const animationManager = { registerAnimation: (a) => running.add(a), unregisterAnimation: (a) => running.delete(a) }
const node = new ElementNode('view')
node.lng = { alpha: 0, _animations: null, stage: { animationManager }, animateProp: CoreNode.prototype.animateProp }
node.rendered = true

ease(node, 'alpha', 1, { duration: 500 })
ease(node, 'alpha', 1, { duration: 1200 })
assert.deepEqual([...running].map((a) => a.duration), [1200])
node.alpha = 0.5
assert.equal(running.size, 0)
console.log('fx ok')
