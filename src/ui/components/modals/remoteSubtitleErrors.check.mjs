// Each status the server can answer a subtitle search or download with gets its own message, so a provider's
// download limit isn't passed off as a generic failure.   node --conditions=browser src/ui/components/modals/remoteSubtitleErrors.check.mjs
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.m?js$/.test(spec)) spec += '.js'
    return next(spec, ctx)
  },
  load(url, ctx, next) {
    if (url.endsWith('/src/services/i18n.js')) {
      return { format: 'module', shortCircuit: true, source: 'export default (s) => s' }
    }
    return next(url, ctx)
  },
})

const { remoteSubtitleDownloadError, remoteSubtitleSearchError } = await import('./remoteSubtitleUtils.js')
const withStatus = (status) => Object.assign(new Error('API Error: ' + status), { status })

assert.equal(remoteSubtitleDownloadError(withStatus(429)), "The subtitle provider's download limit has been reached. Try again later.")
assert.equal(remoteSubtitleDownloadError(withStatus(403)), 'You do not have permission to download subtitles')
assert.equal(remoteSubtitleDownloadError(withStatus(404)), 'That subtitle is no longer available')
assert.equal(remoteSubtitleDownloadError(withStatus(500)), 'Subtitle download failed')
assert.equal(remoteSubtitleDownloadError(new Error('network')), 'Subtitle download failed')
// Search keeps its old wording for anything that isn't a 403 or a 404.
assert.equal(remoteSubtitleSearchError(withStatus(429)), 'Subtitle search failed')
assert.equal(remoteSubtitleSearchError(withStatus(404)), 'No subtitle provider is set up on the server')
console.log('remote subtitle errors ok')
