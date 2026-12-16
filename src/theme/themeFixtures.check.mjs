// Loads every shared fixture that must load in every client: node src/theme/themeFixtures.check.mjs
// The fixtures are the Themes repo's, pinned into ./fixtures by its scripts/sync-fixtures.sh.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseExternalTheme } from './externalTheme.js'

const root = fileURLToPath(new URL('./fixtures/', import.meta.url))
if (!existsSync(root)) {
  console.log('themeFixtures skipped: src/theme/fixtures is missing. Run Themes/scripts/sync-fixtures.sh.')
  process.exit(0)
}

let count = 0
for (const folder of ['good', 'warn']) {
  const dir = root + folder + '/'
  if (!existsSync(dir)) continue
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.theme.json'))) {
    const raw = JSON.parse(readFileSync(dir + name, 'utf8'))
    let spec
    assert.doesNotThrow(() => (spec = parseExternalTheme(raw)), `${folder}/${name} should load`)
    assert.equal(spec.id, raw.id, `${folder}/${name} keeps its id`)
    count++
  }
}
assert.ok(count > 0, 'no good or warn fixtures found')

const bad = readdirSync(root + 'bad').filter((name) => name.endsWith('.theme.json'))
assert.ok(bad.length, 'no bad fixtures found')
for (const name of bad) {
  const path = root + 'bad/' + name
  const raw = JSON.parse(readFileSync(path, 'utf8'))
  const { field } = JSON.parse(readFileSync(path.replace(/\.theme\.json$/, '.expect.json'), 'utf8'))
  assert.throws(() => parseExternalTheme(raw), (e) => e.message.includes(field), `${name} should reject ${field}`)
}

// The fixture that uses every field reads each of them.
const maximal = root + 'good/fixture_v2_maximal.theme.json'
if (existsSync(maximal)) {
  const spec = parseExternalTheme(JSON.parse(readFileSync(maximal, 'utf8')))
  assert.equal(spec.schemaVersion, 2)
  assert.equal(spec.navSurface, 'glass')
  assert.equal(spec.transparentNavbarSurface, true)
  assert.equal(spec.accentTitles && spec.edgeGlow && spec.outlinePanels && spec.isGlass, true)
  assert.equal(spec.bodyFontFamily, 'NeonPulseBody')
  assert.equal(spec.author, 'Moonfin fixtures')
  assert.deepEqual(spec.card, { focusScale: 1.08, focusEffect: 'glow' })
  assert.equal(spec.colors.accentSecondary, '#FF00E5FF')
  assert.equal(spec.colors.card, '#FF161E34')
  assert.equal(spec.layout.tv.sidebarStyle, 'mosaic')
  assert.deepEqual(spec.borders.cardRadius, { topLeft: 12, topRight: 12, bottomRight: 4, bottomLeft: 4 })
}
console.log(`themeFixtures ok (${count} accepted, ${bad.length} rejected)`)
