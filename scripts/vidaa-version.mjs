import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const vidaaVersionFile = 'vidaa-version.txt'

export const readVidaaVersion = () => {
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const { revision } = JSON.parse(readFileSync(new URL('../packaging/vidaa/release.json', import.meta.url), 'utf8'))
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('VIDAA requires a numeric Moonfin major.minor.patch version')
  if (!Number.isSafeInteger(revision) || revision < 1) throw new Error('VIDAA release revision must be a positive integer')
  return `${version}.${revision}`
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(readVidaaVersion())
}
