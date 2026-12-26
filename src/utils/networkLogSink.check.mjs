// Self-check that sign-in secrets stay out of a traced request: node src/utils/networkLogSink.check.mjs
import assert from 'node:assert/strict'
import { setNetworkLogSink, traceRequest } from './networkLogSink.js'

const lines = []
setNetworkLogSink((line) => lines.push(line))
const answer = async () => ({ status: 200 })

await traceRequest('GET', 'https://connect.emby.media/service/user/authenticate?nameOrEmail=me%40example.com&rawpw=hunter2', answer)
await traceRequest('POST', 'https://plex.tv/api/v2/home/users/7/switch?X-Plex-Product=Moonfin&pin=4321', answer)

const traced = lines.join('\n')
for (const secret of ['hunter2', 'example.com', '4321']) {
  assert.ok(!traced.includes(secret), `${secret} was traced`)
}
// What isn't a secret stays readable, or a report can't say which call misbehaved.
assert.ok(traced.includes('X-Plex-Product=Moonfin&pin=***'))
console.log('networkLogSink.check ok')
