// Packages the VIDAA build as an opkg .ipk for Hisense VIDAA TVs that have root and opkg,
// installed as the "Jellyfin" app.
//
//   node scripts/package-vidaa.mjs [--dist <dir>] [--arch <opkg architecture>] [--out <dir>]
//
// The dist defaults to dist/vidaa-modern (npm run build:vidaa). The package holds no compiled
// code, only the web app and scripts for the TV's own Node, so its architecture defaults to all,
// which opkg accepts beside the chip's own name (`opkg print-architecture` lists both).
// opkg on the TV installs relative to /APPS/pkgs, so the package holds:
//
//   jellyfin-moonfin/www/       the built web app and its icon
//   jellyfin-moonfin/build-id   the version and a hash of www, which serve.js puts in every URL
//   jellyfin-moonfin/serve.js   static server for 127.0.0.1:8099
//   jellyfin-moonfin/setup.js   install/uninstall helper, run by postinst and prerm
//   jellyfin-moonfin/service/   boot service for the vendor service manager
//
// Install on the TV, as root, with the vendor library path:
//   opkg install /tmp/jellyfin-moonfin_<version>_<arch>.ipk
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, copyFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, relative, resolve, sep } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { ustarGz } from './ustar.mjs'
import { readVidaaVersion, vidaaVersionFile } from './vidaa-version.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const args = process.argv.slice(2)
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback)
const dist = resolve(root, option('--dist', 'dist/vidaa-modern'))
const arch = option('--arch', 'all')
const meta = join(root, 'packaging', 'vidaa')
const out = resolve(root, option('--out', 'out'))
const PKG = 'jellyfin-moonfin'
const hooks = ['postinst', 'prerm']

if (!existsSync(join(dist, 'index.html'))) throw new Error(`no build in ${dist}; run npm run build:vidaa`)
const version = readVidaaVersion()
const versionFile = join(dist, vidaaVersionFile)
if (!existsSync(versionFile) || readFileSync(versionFile, 'utf8').trim() !== version) {
  throw new Error(`expected VIDAA Web build ${version} in ${dist}; run npm run build:vidaa`)
}
if (readFileSync(join(dist, 'index.html'), 'utf8').includes('window.__moonfinBundle="legacy"')) {
  throw new Error('Cannot package the VidaApp entry for opkg. Run npm run build:vidaa')
}

const listFiles = (dir) => readdirSync(dir, { withFileTypes: true, recursive: true })
  .filter((e) => e.isFile())
  .map((e) => './' + relative(dir, join(e.parentPath ?? e.path, e.name)).split(sep).join('/'))
  .sort()

const dirSize = (dir) => listFiles(dir).reduce((sum, f) => sum + statSync(join(dir, f)).size, 0)

// Root-owned gzipped ustar of the files under dir, paths as ./...
// No directory entries: a "./" entry would make opkg re-own and re-mode /APPS/pkgs itself.
const tarGz = (dir, executable = []) => ustarGz(listFiles(dir).map((path) => {
  const file = join(dir, path)
  const mode = executable.includes(path) || (statSync(file).mode & 0o111) ? 0o755 : 0o644
  return { path, data: readFileSync(file), mode }
}))

// Names the files a build serves, so a rebuilt or reinstalled package gets its own URLs and one
// packaged twice from the same build keeps them.
const buildId = (dir) => {
  const hash = createHash('sha256')
  for (const path of listFiles(dir)) hash.update(path + '\0').update(readFileSync(join(dir, path))).update('\0')
  return `${version.replace(/[^A-Za-z0-9._-]/g, '_')}-${hash.digest('hex').slice(0, 12)}`
}

// ar(1) archive in the layout opkg reads: member names without the GNU trailing slash.
const writeAr = (file, members) => {
  const field = (value, width) => String(value).padEnd(width, ' ').slice(0, width)
  const parts = [Buffer.from('!<arch>\n')]
  for (const { name, data } of members) {
    parts.push(Buffer.from(field(name, 16) + field(0, 12) + field(0, 6) + field(0, 6) +
      field('100644', 8) + field(data.length, 10) + '`\n', 'ascii'), data)
    if (data.length % 2) parts.push(Buffer.from('\n'))
  }
  writeFileSync(file, Buffer.concat(parts))
}

const stage = mkdtempSync(join(tmpdir(), 'moonfin-vidaa-'))
try {
  const data = join(stage, 'data')
  const control = join(stage, 'control')
  const home = join(data, PKG)

  cpSync(dist, join(home, 'www'), { recursive: true })
  copyFileSync(join(root, 'packaging', 'webos', 'icon-130.png'), join(home, 'www', 'icon-130.png'))
  cpSync(join(meta, 'service'), join(home, 'service'), { recursive: true })
  for (const f of ['package.json', 'serve.js', 'setup.js']) copyFileSync(join(meta, f), join(home, f))
  writeFileSync(join(home, 'build-id'), buildId(join(home, 'www')) + '\n')

  mkdirSync(control)
  writeFileSync(join(control, 'control'), [
    `Package: ${PKG}`,
    `Version: ${version}`,
    `Architecture: ${arch}`,
    `AppId: ${PKG}`,
    'AppName: Jellyfin',
    'Section: ns',
    'Priority: optional',
    'Maintainer: Moonfin',
    'Description: Jellyfin client (Moonfin) for Hisense VIDAA',
    'Format: 1',
    'Persistent: false',
    'PackageType: Entry',
    'Userid: 0:0',
    `Installed-Size: ${Math.ceil(dirSize(data) / 1024)}`,
    ''
  ].join('\n'))
  for (const script of hooks) {
    const text = readFileSync(join(meta, script), 'utf8').replace(/\r\n/g, '\n')
    writeFileSync(join(control, script), text)
  }

  mkdirSync(out, { recursive: true })
  const ipk = join(out, `${PKG}_${version}_${arch}.ipk`)
  writeAr(ipk, [
    { name: 'debian-binary', data: Buffer.from('2.0\n') },
    { name: 'control.tar.gz', data: tarGz(control, hooks.map((name) => './' + name)) },
    { name: 'data.tar.gz', data: tarGz(data) }
  ])
  console.log(`Built ${relative(root, ipk)} (${(statSync(ipk).size / 1048576).toFixed(1)} MB)`)
} finally {
  rmSync(stage, { recursive: true, force: true })
}
