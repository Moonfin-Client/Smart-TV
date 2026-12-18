import { Show, createMemo, createSignal, lazy, onCleanup } from 'solid-js'
import { activeElement } from '@solidtv/solid'
import { router } from '../../../app/router.js'
import { focusActivePage } from '../../../state/pages.js'
import { getStore } from '../../../state/store.js'
import { detailsData, playRoute } from '../../../state/libraryRoutes.js'
import { detailTokens } from '../../../pages/Details/modern/tokens.js'

// The long press menu for every card outside Details, with the dialogs its entries open, drawn by
// App over the nav. A held card calls openItemMenu(item, options) with the menu options
// (isContinueWatchingOrNextUp, playImmediately), and focus goes back to the card when it closes.
// Details opens its own, which can also take a title out of the collection or playlist on screen.
let host = null

// The details page's dialogs load with the first menu, or in the background once Home has shown.
export const DetailModals = lazy(() => import('./DetailModals.jsx'))

// Whether the menu opened: false when the item offers nothing, so the hold can act as a press.
export const openItemMenu = (item, options) => (host && item ? host(item, options || {}) : false)

export default function ItemMenuHost() {
  const [used, setUsed] = createSignal(false)
  let modals = null
  let waiting = null
  let back = null
  const tokens = createMemo(() => detailTokens())
  const open = (it) => {
    const kind = { Person: 'person', MusicAlbum: 'album', MusicArtist: 'artist' }[it.Type] || 'details'
    router.to(`/${kind}/${it.Id}`, kind === 'details' ? detailsData(it) : {})
  }
  const page = {
    open,
    // The title's page opens and starts it, so Back from the player lands there.
    playCard: (it, fromStart) => {
      const [path, data] = playRoute(it, fromStart)
      router.to(path, data)
    },
    removeCard: () => Promise.resolve(),
    moveCard: () => Promise.resolve(),
    onModalClosed: () => {
      const el = back
      back = null
      if (el && el.parent && el.setFocus) el.setFocus()
      else focusActivePage()
    },
  }
  host = (item, options) => {
    if (!modals) {
      const from = activeElement()
      // Opened once the dialogs are in, unless the viewer has moved on.
      waiting = () => activeElement() === from && host(item, options)
      setUsed(true)
      if (!modals) return true
      waiting = null
    }
    const user = getStore().user
    back = activeElement()
    const opened = modals.openItemMenu(item, { ...options, isAdmin: !!(user && user.Policy && user.Policy.IsAdministrator) })
    if (!opened) back = null
    return opened
  }
  onCleanup(() => (host = null))
  const ready = (h) => {
    modals = h
    if (waiting) setTimeout(() => waiting && waiting(), 0)
  }
  return (
    <view>
      <Show when={used()}>
        <DetailModals ref={ready} page={page} tokens={tokens()} />
      </Show>
    </view>
  )
}
