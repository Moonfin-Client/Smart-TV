import { api, canRejectRedirects, getApiKey, getServerUrl, getUserId } from '../../services/jellyfinApi.js'
import { getServerPinStatus } from '../../services/serverPinApi.js'
import { all } from '../../state/settings.js'
import { getStore } from '../../state/store.js'
import { isSignInPinEnabled, signInPinFor } from '../../utils/signInPin.js'

// Browsing can fall back to the first saved user. Deletion needs the viewer's
// unique account on the origin, including its current credentials.
const matchesViewer = (srv, token, item) => {
  const store = getStore()
  const name = store.user?.Name?.toLowerCase()
  if (!store.authenticated || !name || store.userId !== getUserId() || !item._serverUserId) return false
  const matches = store.servers.filter((s) => s.url === srv && s.username?.toLowerCase() === name)
  const account = matches.length === 1 && matches[0]
  if (!account || account.userId !== item._serverUserId || account.accessToken !== token) return false
  return !isSignInPinEnabled(signInPinFor(all(), account.userId))
}

export const canDeleteItem = ({ api: client, srv, token }, item) => {
  if (!item.CanDelete || !srv || !token || !canRejectRedirects() || typeof client.deleteItem !== 'function') return false
  if (item._serverUrl && item._serverUrl !== srv) return false
  if (item._serverAccessToken && item._serverAccessToken !== token) return false
  if (client === api && (item._serverUrl || item._serverId || item._serverAccessToken)) return false
  if (srv === getServerUrl()) return token === getApiKey() && (!item._serverUserId || item._serverUserId === getUserId())
  return client !== api && matchesViewer(srv, token, item)
}

// Keep the destination fixed, but revoke confirmation if the viewer switches accounts.
export const deleteAction = (page, item, onDeleted) => {
  const { api: client, srv, token, gen, actTarget } = page
  const target = { api: client, srv, token }
  const source = { ...item }
  const server = getServerUrl()
  const user = getUserId()
  const key = getApiKey()
  const sameSession = () => server === getServerUrl() && user === getUserId() && key === getApiKey()
  const allowed = () => sameSession() && canDeleteItem(target, source)

  return async () => {
    if (!allowed()) throw new Error('Cannot confirm the original account')
    if (srv !== server) {
      // A protected profile must be opened through the normal sign-in gate.
      const account = { serverUrl: srv, userId: source._serverUserId, accessToken: token, serverType: source._serverType || 'jellyfin' }
      const pin = await getServerPinStatus(account, { missingEndpoint: false })
      if (pin !== false || !allowed()) throw new Error('Sign in to the original account before deleting')
    }
    await client.deleteItem(source.Id)
    // A later page or Marquee pick must not be closed by this item's reply.
    if (page.gen === gen && page.actTarget === actTarget && sameSession()) onDeleted()
  }
}
