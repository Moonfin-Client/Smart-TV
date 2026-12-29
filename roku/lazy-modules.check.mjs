// node lazy-modules.check.mjs
import assert from 'node:assert/strict'
import { lazyModules } from './lazy-modules.mjs'

// Runs the modules the way the device does and lists the order they ran in.
const start = (modules, first = 'index') => {
  const out = lazyModules(modules)
  const ran = []
  const mods = {}
  const need = (id) => {
    if (!mods[id]) {
      mods[id] = { exports: {} }
      ran.push(id)
      new Function('exports', 'require', 'module', out[id].code)(mods[id].exports, need, mods[id])
    }
    return mods[id].exports
  }
  return { out, ran, app: need(first) }
}

// A module that only defines things runs when it's first used. One that does something runs up front,
// in its place, even when only a quiet one asked for it.
globalThis.log = []
let t = start({
  index: `const require_quiet = require("quiet"); const require_loud = require("loud"); require("side");
    exports.go = () => require_quiet.twice(2); exports.short = () => { const o = { require_loud }; return o.require_loud.n };`,
  quiet: `const require_dep = require("dep"); const require_table = require("table"); function twice(n) { return n * require_table.BY + require_dep.count(); } exports.twice = twice;`,
  table: `var BY = [1, 2].map((x) => x * 2)[0]; exports.BY = BY;`,
  dep: `var c = 0; log.push("dep"); function count() { return ++c; } exports.count = count;`,
  loud: `log.push("loud"); exports.n = 7;`,
  side: `log.push("side");`,
})
assert.deepEqual(t.ran, ['index', 'dep', 'loud', 'side'])
assert.deepEqual(log, ['dep', 'loud', 'side'], 'modules that do something keep their order')
assert.equal(t.app.go(), 5)
assert.equal(t.app.go(), 6, 'and one copy of it')
assert.deepEqual(t.ran.slice(4), ['quiet', 'table'])
assert.equal(t.app.short(), 7)

// What counts as only defining things
const quiet = (code) => lazyModules({ m: code, live: 'let n = 0; function up() { n++ } exports.up = up; exports.K = 3; Object.defineProperty(exports, "n", { enumerable: true, get: function() { return n; } });', solid: '' }).m.quiet
for (const code of [
  'var a = new Map([["x", 1]]), b = Object.freeze({ a, c: () => start() });',
  'var A = /* @__PURE__ */ (function(Base) { function A2() {} return A2; })(Object);',
  'const require_solid = require("solid"); var [on, setOn] = require_solid.createSignal(false), Page = require_solid.lazy(() => __load("p"));',
  'const require_live = require("live"); var k = require_live.K + 1; exports.k = k;',
  'var W = Math.sin(2), t = typeof window, d = Promise.resolve();',
]) assert.equal(quiet(code), true, code)
for (const code of [
  'start();',
  'var x = start();',
  'var hash = location.hash;',
  'var saved = window.saved || 1;',
  'const require_live = require("live"); var n = require_live.n;',
  'const require_live = require("live"); require_live.up();',
  'const table = {}; ["a"].forEach((k) => { table[k] = 1; });',
  'const table = {}; table.x = 1;',
  'if (1) start();',
  'var t = [1].map((x) => start(x));',
  'class A { static x = start() }',
]) assert.equal(quiet(code), false, code)
console.log('lazy modules ok')
