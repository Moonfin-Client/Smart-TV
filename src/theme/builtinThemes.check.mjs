// The built-in themes match the Themes repo's builtin folder: node --conditions=browser src/theme/builtinThemes.check.mjs
// The copies are pinned into ./builtin by Themes/scripts/sync-builtins.sh, and scripts/builtinThemes.mjs
// writes them into builtinThemes.js. Without a Themes checkout next to this one, only the app's half runs.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { stubUnloadable } from '../../scripts/stubUnloadable.mjs'

stubUnloadable()
const { getAvailableThemes, isBuiltInThemeId } = await import('./themeRegistry.js')
const { default: written } = await import('./builtinThemes.js')

const pinned = fileURLToPath(new URL('./builtin/', import.meta.url))
const names = readdirSync(pinned).filter((n) => n.endsWith('.theme.json')).sort()
assert.deepEqual(names, ['8bit_hero.theme.json', 'glass.theme.json', 'moonfin.theme.json', 'neon_pulse.theme.json'])

const all = getAvailableThemes()
for (const name of names) {
  const raw = JSON.parse(readFileSync(pinned + name, 'utf8'))
  assert.ok(isBuiltInThemeId(raw.id), `${raw.id} is a built-in`)
  assert.deepEqual(written[raw.id], raw, `builtinThemes.js has ${name} as it is, run scripts/builtinThemes.mjs`)
  assert.equal(all[raw.id].displayName, raw.displayName, `${raw.id} loads from its copy`)
  assert.equal(all[raw.id].colors.inputFocused, raw.colors.inputFocused, `${raw.id} draws its copy's colors`)
}

const source = fileURLToPath(new URL('../../../Themes/builtin/', import.meta.url))
if (existsSync(source)) {
  assert.deepEqual(readdirSync(source).filter((n) => n.endsWith('.theme.json')).sort(), names, 'the same built-ins as Themes')
  for (const name of names) {
    assert.equal(readFileSync(pinned + name, 'utf8'), readFileSync(source + name, 'utf8'), `${name} matches Themes/builtin, run its sync-builtins.sh`)
  }
} else {
  console.log('builtinThemes: no Themes checkout next to this one, so the copies were not compared.')
}
console.log('builtinThemes ok')
