import { api, canRejectRedirects, getApiKey, getServerType, getServerUrl, getUserId } from '../../services/jellyfinApi.js'
import { getStore } from '../../state/store.js'
import { isPlexServer } from '../../utils/plexUrls.js'

// A saved browsing account can be offered for sign-in. Even an identical
// username on two servers does not authorize a delete on the other one.
const targetFor = ({ api: client, srv, token }, item) => {
  if (!item.CanDelete || !item.Id || !srv || !token || typeof client.deleteItem !== 'function') return null
  const local = srv === getServerUrl()
  const type = local ? getServerType() : item._serverType || 'jellyfin'
  if (type === 'silo') return null
  // Plex has its own delete transport. Keep it limited to the signed-in server.
  if (type === 'plex' ? !local : !canRejectRedirects()) return null
  if (client === api) {
    if (!local || item._serverUrl || item._serverId || item._serverAccessToken || item._serverUserId) return null
  } else {
    if (item._serverUrl !== srv || item._serverAccessToken !== token || !item._serverUserId) return null
    if ((item._serverType || 'jellyfin') !== type || (isPlexServer(srv) && type !== 'plex')) return null
  }
  if (local) {
    if (token !== getApiKey() || !getUserId() || (item._serverUserId && item._serverUserId !== getUserId())) return null
    return { client }
  }
  const store = getStore()
  if (!store.authenticated || store.userId !== getUserId() || !item._serverId) return null
  const account = store.servers.find((s) => s.serverId === item._serverId && s.userId === item._serverUserId &&
    s.url === srv && s.accessToken === token && (s.serverType || 'jellyfin') === type)
  return account?.username ? { account } : null
}

export const canDeleteItem = (page, item) => !!targetFor(page, item)

export const deleteAction = (page, item, onDeleted, switchUser) => {
  const { api: client, srv, token, gen, actTarget } = page
  const target = { api: client, srv, token }
  const source = { ...item }
  const original = targetFor(target, source)
  if (!original) return null
  const server = getServerUrl()
  const user = getUserId()
  const key = getApiKey()
  const type = getServerType()
  const sameSession = () => server === getServerUrl() && user === getUserId() && key === getApiKey() && type === getServerType()
  const samePage = () => page.gen === gen && page.actTarget === actTarget
  if (original.account) {
    const { username, name } = original.account
    return {
      username, serverName: name || srv,
      switchUser: () => {
        const account = sameSession() && samePage() && targetFor(target, source)?.account
        if (!account) throw new Error('Cannot switch to the original account')
        return switchUser(account, source.Id)
      },
    }
  }
  return {
    remove: async () => {
      if (!sameSession() || targetFor(target, source)?.client !== client) throw new Error('Cannot confirm the original account')
      await client.deleteItem(source.Id)
      // A later page or Marquee pick must not be closed by this item's reply.
      if (samePage() && sameSession()) onDeleted()
    },
  }
}
