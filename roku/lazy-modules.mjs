// Has each module run when something in it is first used, where that can't change what the app does.
//
// It takes the app as CommonJS modules, as Rolldown writes them: `const require_x = require("./x")` at
// the top, then `require_x.name` at each use. A module is quiet when loading it only defines things: it
// starts nothing, registers nothing and reads nothing that changes. A quiet module's require moves to
// its first use. Every other module still runs where it did, in the same order, including the ones
// that were only reached through a quiet one.
import { createRequire } from 'node:module'
import path from 'node:path'

const appRequire = createRequire(path.join(import.meta.dirname, '../package.json'))
const { parseSync, traverse } = appRequire('@babel/core')

const requireOf = (n) =>
  n && n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'require' && n.arguments.length === 1 && n.arguments[0].type === 'StringLiteral' ? n.arguments[0].value : null

const MAKERS = new Set(['Map', 'Set', 'WeakMap', 'WeakSet', 'RegExp', 'Array', 'Uint8Array', 'Uint16Array', 'Uint32Array', 'Float32Array', 'Uint8ClampedArray'])
// The engine's own names, which are the same whenever they're read. Any other global (window, location,
// localStorage) can change, so a module reading one as it loads isn't quiet.
const FIXED = new Set(['undefined', 'NaN', 'Infinity', 'Object', 'Array', 'String', 'Number', 'Boolean', 'Symbol', 'Math', 'JSON', 'Date', 'Error', 'RegExp', 'Promise', 'Map', 'Set', 'exports'])
const FIXED_CALLS = {
  Object: new Set(['freeze', 'keys', 'values', 'entries', 'fromEntries', 'create']),
  Math: new Set(['abs', 'ceil', 'cos', 'floor', 'max', 'min', 'pow', 'round', 'sin', 'sqrt', 'tan']),
  Promise: new Set(['resolve']),
}
// Methods that make a new value, given functions that are quiet themselves.
const COPY_CALLS = new Set(['map', 'filter', 'concat', 'slice', 'flat', 'flatMap', 'join', 'split', 'reduce', 'some', 'every', 'find', 'indexOf', 'includes', 'toLowerCase', 'toUpperCase', 'replace', 'repeat', 'trim'])
// Solid's calls that only make a value, and esbuild's helper that puts getters on an object.
const MAKER_CALLS = new Set(['lazy', 'createSignal', 'createContext', '__export'])

// Whether evaluating an expression can only make a value. `known(name)` says a name is the module's own,
// and `live(node)` that a member read is of an export that gets reassigned, so when it's read matters.
const quietExpression = (n, at) => {
  const q = (x) => !x || quietExpression(x, at)
  switch (n.type) {
    case 'StringLiteral': case 'NumericLiteral': case 'BooleanLiteral': case 'NullLiteral': case 'RegExpLiteral': case 'BigIntLiteral':
    case 'FunctionExpression': case 'ArrowFunctionExpression':
      return true
    case 'Identifier': return FIXED.has(n.name) || at.known(n.name)
    case 'TemplateLiteral': return n.expressions.every(q)
    case 'ParenthesizedExpression': return q(n.expression)
    case 'UnaryExpression': return n.operator !== 'delete' && ((n.operator === 'typeof' && n.argument.type === 'Identifier') || q(n.argument))
    case 'BinaryExpression': case 'LogicalExpression': return q(n.left) && q(n.right)
    case 'ConditionalExpression': return q(n.test) && q(n.consequent) && q(n.alternate)
    case 'SequenceExpression': return n.expressions.every(q)
    case 'ArrayExpression': return n.elements.every((e) => !e || q(e.type === 'SpreadElement' ? e.argument : e))
    case 'ObjectExpression':
      return n.properties.every((p) => (p.type === 'SpreadElement' ? q(p.argument) : p.type === 'ObjectMethod' ? !p.computed || q(p.key) : (!p.computed || q(p.key)) && q(p.value)))
    case 'MemberExpression': case 'OptionalMemberExpression':
      return !at.live(n) && (requireOf(n.object) != null || q(n.object)) && (!n.computed || q(n.property))
    case 'NewExpression': return n.callee.type === 'Identifier' && MAKERS.has(n.callee.name) && n.arguments.every(q)
    case 'CallExpression': {
      const c = n.callee
      // Babel and esbuild mark a lowered class, and libraries their own calls, as free of side effects.
      if ((n.leadingComments || []).some((x) => /[@#]__PURE__/.test(x.value))) return n.arguments.every(q)
      if (c.type === 'Identifier') return c.name === 'Symbol' && n.arguments.every(q)
      if (c.type !== 'MemberExpression' || c.computed) return false
      const [on, name] = [c.object, c.property.name]
      if (on.type === 'Identifier' && FIXED_CALLS[on.name]) return FIXED_CALLS[on.name].has(name) && n.arguments.every(q)
      if (MAKER_CALLS.has(name) && on.type === 'Identifier' && at.required(on.name)) return n.arguments.every(q)
      // A callback has to be one quiet expression over its own arguments and constants.
      const callback = (f) => f.body.type !== 'BlockStatement' && f.params.every((x) => x.type === 'Identifier') && quietExpression(f.body, { ...at, known: (x) => at.known(x) || f.params.some((y) => y.name === x) })
      return COPY_CALLS.has(name) && q(on) && n.arguments.every((a) => (a.type === 'ArrowFunctionExpression' ? callback(a) : a.type !== 'FunctionExpression' && a.type !== 'Identifier' && q(a)))
    }
    default: return false
  }
}

const isExports = (n) => n.type === 'Identifier' && n.name === 'exports'
const isDefineProperty = (n) => n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.object.name === 'Object' && n.callee.property.name === 'defineProperty'
const isPlainName = (n) => n.type === 'Identifier' || (n.type === 'ArrayPattern' && n.elements.every((e) => !e || e.type === 'Identifier'))

const quietStatement = (n, at) => {
  switch (n.type) {
    case 'FunctionDeclaration': case 'EmptyStatement': return true
    case 'VariableDeclaration': return n.declarations.every((d) => isPlainName(d.id) && (!d.init || requireOf(d.init) != null || quietExpression(d.init, at)))
    case 'ExpressionStatement': {
      const e = n.expression
      if (requireOf(e) != null) return true
      // exports.name = value, and a getter for an export that gets reassigned
      if (e.type === 'AssignmentExpression') return e.left.type === 'MemberExpression' && isExports(e.left.object) && quietExpression(e.right, at)
      return (isDefineProperty(e) && isExports(e.arguments[0])) || quietExpression(e, at)
    }
    default: return false
  }
}

// `modules` maps an id to its code. The ids in the requires are the map's own. Returns each module's
// new code, the modules it still runs up front (`eager`), and every one it can reach (`uses`).
export const lazyModules = (modules) => {
  const info = {}
  for (const id in modules) {
    const ast = parseSync(modules[id], { babelrc: false, configFile: false, sourceType: 'script' })
    const top = {}
    const uses = []
    const liveNames = new Set()
    let program
    traverse(ast, {
      Program(p) {
        program = p
      },
      CallExpression(p) {
        const to = requireOf(p.node)
        if (to != null && uses.indexOf(to) < 0) uses.push(to)
      },
    })
    for (const n of ast.program.body) {
      const d = n.type === 'VariableDeclaration' && n.declarations.length === 1 && n.declarations[0]
      const to = d && d.id.type === 'Identifier' ? requireOf(d.init) : null
      if (to != null) top[d.id.name] = { to, node: n }
      if (n.type === 'ExpressionStatement' && isDefineProperty(n.expression) && isExports(n.expression.arguments[0]) && n.expression.arguments[1].type === 'StringLiteral') liveNames.add(n.expression.arguments[1].value)
    }
    info[id] = { ast, program, top, uses, liveNames }
  }
  for (const id in info) {
    const { ast, program, top } = info[id]
    const live = (n) => {
      const from = requireOf(n.object) || (n.object.type === 'Identifier' && top[n.object.name] && top[n.object.name].to)
      if (!from) return false
      return n.computed || !info[from] || info[from].liveNames.has(n.property.name)
    }
    const at = { live, known: (name) => !!program.scope.bindings[name], required: (name) => !!top[name] }
    info[id].quiet = ast.program.body.every((n) => quietStatement(n, at))
  }

  // The modules that have to run when `id` is asked for: itself, or what a quiet one reaches.
  const fronts = {}
  const front = (id) => {
    if (!info[id].quiet) return [id]
    if (!fronts[id]) fronts[id] = [...new Set(info[id].uses.flatMap(front))]
    return fronts[id]
  }

  const out = {}
  for (const id in info) {
    const { ast, program, top, uses, quiet } = info[id]
    const src = modules[id]
    const edits = []
    const eager = []
    const run = (ids) => {
      const more = ids.filter((x) => eager.indexOf(x) < 0)
      eager.push(...more)
      return more.map((x) => `require(${JSON.stringify(x)});`).join('')
    }
    for (const n of ast.program.body) {
      const bare = n.type === 'ExpressionStatement' && requireOf(n.expression)
      if (bare && info[bare].quiet) edits.push([n.start, n.end, run(front(bare))])
      else if (bare) eager.push(bare)
    }
    for (const name in top) {
      const { to, node } = top[name]
      if (!info[to].quiet) {
        eager.push(to)
        continue
      }
      edits.push([node.start, node.end, `${run(front(to))}var ${name};`])
      for (const p of program.scope.bindings[name].referencePaths) {
        const get = `(${name}||(${name}=require(${JSON.stringify(to)})))`
        edits.push([p.node.start, p.node.end, p.parent.type === 'ObjectProperty' && p.parent.shorthand ? `${name}:${get}` : get])
      }
    }
    let code = ''
    let at = 0
    for (const [from, to, text] of edits.sort((a, b) => a[0] - b[0])) {
      code += src.slice(at, from) + text
      at = to
    }
    out[id] = { code: code + src.slice(at), eager, uses, quiet }
  }
  return out
}
