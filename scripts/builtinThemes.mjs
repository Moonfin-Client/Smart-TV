// Writes src/theme/builtinThemes.js from the built-in themes pinned in src/theme/builtin, which
// Themes/scripts/sync-builtins.sh refreshes. Run it after a sync: node scripts/builtinThemes.mjs
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

const dir = new URL('../src/theme/builtin/', import.meta.url)
const themes = {}
for (const name of readdirSync(dir).filter((n) => n.endsWith('.theme.json')).sort()) {
  const raw = JSON.parse(readFileSync(new URL(name, dir), 'utf8'))
  themes[raw.id] = raw
}
const body = JSON.stringify(themes, null, '\t')
writeFileSync(
  new URL('../src/theme/builtinThemes.js', import.meta.url),
  `// Written by scripts/builtinThemes.mjs from src/theme/builtin. Don't edit it by hand.\nexport default ${body};\n`
)
console.log('builtinThemes.js written with', Object.keys(themes).join(', '))
