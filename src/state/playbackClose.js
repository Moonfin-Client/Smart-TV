// A player closes without waiting for the server to answer its stop, which can take seconds while a
// transcode ends. Until then the server still gives out the old resume point and may hold the stream (a
// Live TV tuner, say), so Home's catch-up and the next player wait for it here.
let closing = null

// The stop still on its way, or null.
export const playbackClosing = () => closing

export const closePlayback = (stop) => {
  const done = Promise.all([closing, Promise.resolve(stop).catch(() => {})]).then(() => {
    if (closing === done) closing = null
  })
  closing = done
  return done
}

// What the pages show as the resume point until the server has the stop. Servers drop a point in the first
// few percent. One near the end, or in a short video, may count as watched, so that's left for them to say
// unless it played to its end.
const START = 0.05
const END = 0.9
const SHORT_TICKS = 300 * 10000000
export const WATCHED = { PlaybackPositionTicks: 0, PlayedPercentage: null, Played: true }
export const resumePatch = (ticks, runTicks, ended) => {
  const at = ticks / runTicks
  if (ended && at > END) return WATCHED
  if (!(runTicks >= SHORT_TICKS) || !(ticks >= 0)) return null
  if (at > END) return null
  return at < START ? { PlaybackPositionTicks: 0, PlayedPercentage: null } : { PlaybackPositionTicks: ticks, PlayedPercentage: at * 100 }
}
