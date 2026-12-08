// The runtime a details page shows and when watching it would end, the same in every style.
import { formatPlaybackEndsAt } from '../../utils/playbackTimeLabels.js'

const TICKS_PER_SECOND = 10000000

const ticksOf = (x) => (x && x.RunTimeTicks > 0 ? x.RunTimeTicks : 0)

export const detailRuntimeTicks = (item, source, episodes) => {
  if (ticksOf(source)) return source.RunTimeTicks
  if (item.Type === 'Season') {
    const total = (episodes || []).reduce((sum, ep) => sum + ticksOf(ep), 0)
    if (total > 0) return total
  }
  return ticksOf(item)
}

// "Ends at" counts only what's left to watch, a season's unplayed episodes or the item past its resume point.
export const detailEndsAt = (item, ticks, episodes, s) => {
  let left = ticks
  if (item.Type === 'Season') {
    // A season's played percentage counts episodes, not time.
    const unwatched = (episodes || []).reduce((sum, ep) => {
      const ud = ep.UserData || {}
      if (ud.Played) return sum
      const rest = ticksOf(ep) - (ud.PlaybackPositionTicks || 0)
      return rest > 0 ? sum + rest : sum
    }, 0)
    if (unwatched > 0) left = unwatched
  } else {
    const pct = (item.UserData && item.UserData.PlayedPercentage) || 0
    if (pct > 0 && pct < 100) left = ticks * (1 - pct / 100)
  }
  return formatPlaybackEndsAt(left / TICKS_PER_SECOND, s.clockDisplay, s.timeOffsetHours)
}
