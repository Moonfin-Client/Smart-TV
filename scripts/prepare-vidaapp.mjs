import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { bootTags } from './bootPage.mjs'

const dist = new URL('../dist/vidaa-legacy/', import.meta.url)
const entry = new URL('index.html', dist)
const html = readFileSync(entry, 'utf8')
const app = '<div id="app"></div>'
const start = html.indexOf(app)
const end = html.lastIndexOf('</body>')
if (start < 0 || end < start) throw new Error('VIDAA index.html is missing its app or body')

// The locally installed page starts from a file URL. Boot the classic
// SystemJS bundle directly, including in browsers that support ES modules.
const tags = bootTags(html, html).legacy
const bootstrap = '<script>window.__moonfinBundle="legacy"</script>'
// The UI uses a 1080p canvas even on a 720p TV. Leave the video and subtitle layers alone.
const fit = '<style>@media (max-width: 1919px) { #app > canvas { max-width: 100vw; max-height: 56.25vw; } }</style>'
const head = html.slice(0, start + app.length).replace('</head>', fit + '</head>')
writeFileSync(entry, head + bootstrap + tags + html.slice(end))

for (const name of ['icon-80.png', 'icon-130.png', 'splash.png']) {
  copyFileSync(new URL('../packaging/webos/' + name, import.meta.url), new URL('assets/' + name, dist))
}
