// Lays the bundle out so the Roku compiles as little as it can. A sideloaded app ships JavaScript, and
// the device compiles each function the first time it's called. That takes longer the more names are in
// scope around the function: about 1 ms with a few dozen, and 9 ms with four thousand. A bundle puts
// the whole app's names in one scope, so here every module is a function of its own that reaches the
// others through require, and one that only defines things runs when it's first used (lazy-modules.mjs).
// Modules only a page behind an import() needs ship as text, which isn't even looked at until the page
// is first loaded (src/bridge/pageLoader.js).
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { lazyModules } from './lazy-modules.mjs'

const here = import.meta.dirname
const appRequire = createRequire(path.join(here, '../package.json'))
const literal = (v) => JSON.stringify(v).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')

// The browser stand-ins have to run before every other module, and splitting only keeps each module
// after its own imports. They're bundled on their own and go first in the file.
const leaveOutGlobals = {
  name: 'leave-out-globals',
  setup(build) {
    build.onResolve({ filter: /^\.\/bridge\/globals$/ }, () => ({ path: 'globals-run-first', namespace: 'leave-out-globals' }))
    build.onLoad({ filter: /.*/, namespace: 'leave-out-globals' }, () => ({ contents: '' }))
  },
}

// `before` holds the plugins the browser stand-ins compile with, the ones the rest of the app gets.
export const splitPages = (before) => ({
  name: 'split-pages',
  setup(build) {
    const o = build.initialOptions
    const { outfile, target, supported } = o
    const root = o.absWorkingDir || here
    const minify = { minifyWhitespace: o.minifyWhitespace, minifyIdentifiers: o.minifyIdentifiers, minifySyntax: true }
    const parts = path.join(here, 'dist-build/parts')
    const plugins = [leaveOutGlobals, ...o.plugins.filter((p) => p.name !== 'split-pages')]
    delete o.outfile
    // This first pass only finds out which modules the app has.
    Object.assign(o, { format: 'esm', splitting: true, outdir: parts, metafile: true, sourcemap: false, write: false })
    leaveOutGlobals.setup(build)

    build.onEnd(async (result) => {
      if (result.errors.length) return
      const { esbuild } = build
      const used = new Set()
      for (const out of Object.values(result.metafile.outputs)) {
        for (const [file, { bytesInOutput }] of Object.entries(out.inputs)) {
          if (bytesInOutput && /^[^:<]+\.([mc]?js|jsx|tsx?)$/.test(file)) used.add(path.resolve(root, file))
        }
      }
      const first = path.resolve(root, [o.entryPoints].flat()[0])
      used.delete(first)

      // With each module an entry point, esbuild keeps each in a file of its own. Only modules that
      // import each other in a circle share one.
      rmSync(parts, { recursive: true, force: true })
      await esbuild.build({
        ...o, plugins, write: true, metafile: false, entryNames: '[name]', chunkNames: 's-[hash]',
        entryPoints: Object.fromEntries([['index', first], ...[...used].map((file, i) => ['m' + i, file])]),
        minifyWhitespace: false, minifyIdentifiers: false, minifySyntax: true,
      })

      // Rolldown turns each file into CommonJS whose exports are plain properties, where esbuild's are
      // getters.
      const { rolldown } = appRequire('rolldown')
      const bundle = await rolldown({
        input: path.join(parts, 'index.js'), platform: 'neutral', treeshake: false, logLevel: 'warn',
        transform: { define: { 'import.meta': '{}' } },
      })
      const { output } = await bundle.generate({ format: 'cjs', exports: 'named', preserveModules: true, entryFileNames: '[name]', chunkFileNames: '[name]' })
      await bundle.close()
      const chunks = {}
      for (const c of output) if (c.type === 'chunk') chunks[c.fileName] = c

      // One function as minified source. It's assigned while esbuild sees it, since an unused one is dropped.
      const fn = async (code) => {
        const js = (await esbuild.transform(`__m=${code}`, { ...minify, target, supported, legalComments: 'none' })).code.trim()
        if (!/^__m\s*=/.test(js)) throw new Error('split-pages: a function was lost in minifying')
        return js.replace(/^__m\s*=\s*/, '').replace(/;$/, '')
      }
      const modules = {}
      for (const [id, c] of Object.entries(chunks)) {
        const dir = path.posix.dirname(id)
        const known = (to) => {
          const name = path.posix.join(dir, to)
          if (!chunks[name]) throw new Error(`split-pages: ${id} asks for ${name}, which isn't in the app`)
          return literal(name)
        }
        modules[id] = c.code
          .replace(/\bPromise\.resolve\(\)\.then\(\(\) => require\("(\.[^"]+)"\)\)/g, (_, to) => `__load(${known(to)})`)
          .replace(/\bimport\(\s*"(\.[^"]+)"\s*\)/g, (_, to) => `__load(${known(to)})`)
          .replace(/\brequire\("(\.[^"]+)"\)/g, (_, to) => `require(${known(to)})`)
      }
      const lazy = lazyModules(modules)
      const source = {}
      await Promise.all(Object.keys(lazy).map(async (id) => (source[id] = await fn(`function(exports,require,module){${lazy[id].code}\n}`))))

      const core = new Set()
      const walk = (id) => {
        if (core.has(id)) return
        core.add(id)
        lazy[id].uses.forEach(walk)
      }
      walk('index')
      const later = Object.keys(lazy).filter((id) => !core.has(id))
      if (core.size < 2 || !later.length) throw new Error('split-pages: the app came out in one piece')
      const deps = Object.fromEntries(later.map((id) => [id, [lazy[id].eager, lazy[id].uses.filter((x) => lazy[id].eager.indexOf(x) < 0)]]))
      const texts = Object.fromEntries(later.map((id) => [id, source[id]]))
      const made = [...core].map((id) => `${literal(id)}:${source[id]}`).join(',\n')

      const loaderSource = readFileSync(path.join(here, 'src/bridge/pageLoader.js'), 'utf8')
      const loader = await fn(loaderSource.slice(loaderSource.indexOf('(made, texts, deps) =>')))
      const globals = await esbuild.build({
        entryPoints: [path.join(here, 'src/bridge/globals.js')], bundle: true, write: false, format: 'iife',
        platform: 'neutral', target, supported, legalComments: 'none', plugins: before, ...minify,
      })
      mkdirSync(path.dirname(outfile), { recursive: true })
      writeFileSync(
        outfile,
        `"use strict";${globals.outputFiles[0].text.trim()}\n` +
          `(function(){var L=(${loader})({${made}},${literal(texts)},${literal(deps)});globalThis.__load=L.load;L.need("index")})();\n`,
      )
      const size = (ids) => Math.round(ids.reduce((sum, id) => sum + source[id].length, 0) / 1024)
      console.log(`Split bundle: ${size([...core])} KB in ${core.size} modules for the first screen, ${size(later)} KB in ${later.length} loaded with their pages`)
    })
  },
})
