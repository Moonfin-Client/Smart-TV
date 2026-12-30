// Decides whether finishing an episode with Autoplay Next Episode off opens the next episode's
// details page instead of returning to the previous screen.
export const resolveEpisodeCompletionTarget = ({ autoPlay, behavior, currentItem, nextItem }) => {
  if (autoPlay) return null
  if (behavior !== 'nextEpisode') return null
  if (!currentItem || currentItem.Type !== 'Episode') return null
  if (!nextItem || nextItem.Type !== 'Episode' || !nextItem.Id) return null
  if (nextItem.LocationType === 'Virtual' || nextItem.IsVirtualItem || nextItem.IsMissing || nextItem.IsPlaceholder) return null
  const currentServer = currentItem._serverId || currentItem._serverUrl || ''
  const nextServer = nextItem._serverId || nextItem._serverUrl || ''
  if (String(nextItem.Id) === String(currentItem.Id) && currentServer === nextServer) return null
  return nextItem
}

const sameServer = (a, b) => {
  const sa = (a && (a._serverId || a._serverUrl || a.serverId || a.serverUrl)) || ''
  const sb = (b && (b._serverId || b._serverUrl || b.serverId || b.serverUrl)) || ''
  return sa === sb
}

// Leaves the player route after an episode finishes. When [nextItem] is provided, opens its
// details page — replacing the finished (or launching) episode's own details page if that was
// directly under the player so Back returns to the parent screen instead of stacking completed
// episodes. When Marquee style ('v10') already sits on the next episode's series page, simply pops
// back instead of stacking a duplicate series page after marqueeRedirect.
export const exitToEpisodeCompletion = async (
  router,
  { finishedItem, launchedItemId, nextItem, server, detailScreenStyle, onMarqueeReturn }
) => {
  if (!nextItem) {
    router.back()
    return
  }
  const data = server ? { server } : {}
  const history = router.history || []
  const prev = history[history.length - 1]
  const samePrevServer = !!prev && sameServer(prev.data && prev.data.server, server)

  if (
    detailScreenStyle === 'v10' &&
    nextItem.SeriesId &&
    nextItem.SeasonId &&
    samePrevServer &&
    prev.path === `/details/${nextItem.SeriesId}`
  ) {
    if (onMarqueeReturn) {
      onMarqueeReturn({ seriesId: nextItem.SeriesId, seasonId: nextItem.SeasonId, episodeId: nextItem.Id, server })
    }
    router.back()
    return
  }

  const finishedPath = finishedItem && finishedItem.Id ? `/details/${finishedItem.Id}` : ''
  const launchedPath = launchedItemId ? `/details/${launchedItemId}` : ''
  const replacesUnderlying =
    samePrevServer && ((!!finishedPath && prev.path === finishedPath) || (!!launchedPath && prev.path === launchedPath))

  if (replacesUnderlying) router.back()
  await router.to(`/details/${nextItem.Id}`, data, { replace: true })
}
