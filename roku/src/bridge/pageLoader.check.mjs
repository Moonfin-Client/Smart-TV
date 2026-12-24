// node src/bridge/pageLoader.check.mjs
import assert from 'node:assert/strict'
import { pageLoader } from './pageLoader.js'

// A page that needs a shared module and one of the first screen's, and a second page sharing the same module
globalThis.ran = []
const made = () => ({ core: (e, r) => (ran.push('core'), (e.one = r('base').n)), base: (e) => (ran.push('base'), (e.n = 1)) })
const texts = () => ({
  a: 'function(e,r){ran.push("a");e.v=r("shared").n+r("core").one}',
  b: 'function(e,r){ran.push("b");e.v=r("shared").n*2}',
  shared: 'function(e){ran.push("shared");e.n=20}',
  c: 'function(e,r){ran.push("c");e.v=()=>r("later").n}',
  later: 'function(e){ran.push("later");e.n=3}',
  broken: 'function(){ran.push("broken");throw new Error("broken")}',
  last: 'function(){ran.push("last")}',
  slow1: 'function(){const t=Date.now()+20;while(Date.now()<t);}',
  slow2: 'function(){const t=Date.now()+20;while(Date.now()<t);}',
  slow: 'function(e){e.v="slow"}',
  bad: 'function(e){ syntax error here }',
  throws: 'function(e){e.half=1;throw new Error("page failed")}',
})
const deps = { a: [['shared', 'core'], []], b: [['shared'], []], slow: [['slow1', 'slow2'], []], c: [['shared'], ['later']], later: [['shared'], ['broken', 'last']] }
const L = pageLoader(made(), texts(), deps)
assert.equal(L.need('core').one, 1)
assert.deepEqual(ran, ['core', 'base'], "a module runs when it's first needed")

ran.length = 0
const a = L.load('a')
assert.deepEqual(ran, [], 'nothing runs in the turn that asks')
assert.equal((await a).v, 21)
assert.equal((await L.load('b')).v, 40)
assert.deepEqual(ran, ['shared', 'a', 'b'], 'each module runs once, after the ones it imports')
assert.equal(await L.load('a'), await a, 'a page opens once')

// Other work gets in between slow modules
let turns = 0
const count = setInterval(() => turns++, 0)
assert.equal((await L.load('slow')).v, 'slow')
clearInterval(count)
assert.ok(turns >= 2, `timers ran ${turns} times while the page loaded`)

// Two asks for one page while it's loading get the same page
ran.length = 0
const M = pageLoader(made(), texts(), deps)
const [x, y] = await Promise.all([M.load('b'), M.load('b')])
assert.equal(x, y)
assert.deepEqual(ran, ['shared', 'b'])

// What a page only reaches in use doesn't hold it up. It runs afterwards, or when it's used.
ran.length = 0
const c = await pageLoader(made(), texts(), deps).load('c')
assert.deepEqual(ran, ['shared', 'c'])
await new Promise((resolve) => setTimeout(resolve, 40))
assert.deepEqual(ran, ['shared', 'c', 'broken', 'last', 'later'])
assert.equal(c.v(), 3)

// What an earlier page left for later waits while another page loads
ran.length = 0
const N = pageLoader(made(), texts(), deps)
await N.load('c')
const slow = N.load('slow')
await new Promise((resolve) => setTimeout(resolve, 25))
assert.deepEqual(ran, ['shared', 'c'], 'nothing left over runs before the page that was asked for')
assert.equal((await slow).v, 'slow')
await new Promise((resolve) => setTimeout(resolve, 40))
assert.deepEqual(ran, ['shared', 'c', 'broken', 'last', 'later'])

// A page that fails doesn't hold the rest up
ran.length = 0
const P = pageLoader(made(), texts(), deps)
const failed = assert.rejects(P.load('throws'), /page failed/)
await P.load('c')
await failed
await new Promise((resolve) => setTimeout(resolve, 40))
assert.deepEqual(ran, ['shared', 'c', 'broken', 'last', 'later'])

// A page that fails says so every time, instead of handing over half its exports
await assert.rejects(L.load('bad'), SyntaxError)
await assert.rejects(L.load('throws'), /page failed/)
await assert.rejects(L.load('throws'), /page failed/)
await assert.rejects(L.load('missing'))
console.log('page loader ok')
