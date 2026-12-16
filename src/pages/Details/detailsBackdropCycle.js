import { getBackdropId, getImageUrl } from '../../utils/helpers.js'
import { shuffled } from '../../utils/shuffled.js'

const INTERVALS_MS = [5000, 10000, 15000, 30000]

// How long each backdrop shows: one of the durations Settings offers, else 15 seconds.
export const backdropIntervalMs = (value) => (INTERVALS_MS.indexOf(Number(value)) >= 0 ? Number(value) : 15000)

// Every backdrop the page can show, the item's own or else its parent's. Each carries its tag, so the TV keeps the picture.
export const detailBackdropUrls = (serverUrl, item) => {
  const id = getBackdropId(item)
  if (!id) return []
  const tags = id === item.Id ? item.BackdropImageTags : item.ParentBackdropImageTags
  return tags
    .map((tag, i) => getImageUrl(serverUrl, id, i ? `Backdrop/${i}` : 'Backdrop', { maxWidth: 1920, quality: 90, tag }))
    .filter((url, i, all) => url && all.indexOf(url) === i)
}

// The backdrop of one of a person's titles, picked at random, or '' while none of them has one.
export const borrowedBackdropUrl = (serverUrl, titles) => {
  const pool = titles.filter((t) => t.BackdropImageTags && t.BackdropImageTags.length)
  const pick = pool[Math.floor(Math.random() * pool.length)]
  return pick ? detailBackdropUrls(serverUrl, pick)[0] : ''
}

// The action row's glass: the backdrop showing, small and blurred by the server.
export const glassBackdropUrl = (url) => `${url.replace('maxWidth=1920', 'maxWidth=640')}&blur=3`

// Moves through a page's backdrops, calling onTick at each change. A shuffle keeps the first backdrop first, so
// the page opens on the one it always has, and never shows the same one twice in a row. Nothing moves while
// hidden() says the page is out of sight.
export const createBackdropCycler = (onTick, hidden) => {
  let key = ''
  let order = []
  let at = 0
  let mix = false
  let timer = null
  const tick = () => {
    if (hidden()) return
    at = (at + 1) % order.length
    if (at === 0 && mix) {
      const last = order[order.length - 1]
      order = shuffled(order)
      if (order[0] === last) order.push(order.shift())
    }
    onTick()
  }
  const stop = () => {
    clearInterval(timer)
    timer = null
    key = ''
  }
  // The backdrop to show. The cycle starts over only when the backdrops or the settings change.
  const sync = (urls, shuffle, intervalMs) => {
    const next = [shuffle, intervalMs].concat(urls).join('\n')
    if (next !== key) {
      stop()
      key = next
      mix = shuffle
      order = shuffle ? urls.slice(0, 1).concat(shuffled(urls.slice(1))) : urls
      at = 0
      if (urls.length > 1) timer = setInterval(tick, intervalMs)
    }
    return order[at] || ''
  }
  return { sync, stop }
}
