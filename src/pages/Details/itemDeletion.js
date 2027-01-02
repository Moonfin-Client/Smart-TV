import { api, canRejectRedirects, getApiKey, getServerType, getServerUrl, getUserId, sessionGuard } from '../../services/jellyfinApi.js'
import { getStore } from '../../state/store.js'
import { isPlexServer } from '../../utils/plexUrls.js'

// A saved browsing account can be offered for sign-in. Even an identical
// username on two servers does not authorize a delete on the other one.
const targetFor = ({ api: client, srv, token }, item) => {
  if (!item.CanDelete || !item.Id || !srv || !token || !client) return null
  const local = srv === getServerUrl()
  const type = local ? getServerType() : item._serverType || 'jellyfin'
  if (!canRejectRedirects(type) || type === 'silo' || (type === 'plex' && !local)) return null
  if (client === api) {
    if (!local || item._serverUrl || item._serverId || item._serverAccessToken || item._serverUserId) return null
  } else {
    if (item._serverUrl !== srv || item._serverAccessToken !== token || !item._serverUserId) return null
    if ((item._serverType || 'jellyfin') !== type || (isPlexServer(srv) && type !== 'plex')) return null
  }
  if (local) {
    if (token !== getApiKey() || !getUserId() || (item._serverUserId && item._serverUserId !== getUserId())) return null
    // Only the signed-in client can delete, after matching the item's origin.
    return typeof api.deleteItem === 'function' ? { remove: api.deleteItem } : null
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
  const sameSession = sessionGuard()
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
      if (!sameSession() || targetFor(target, source)?.remove !== original.remove) throw new Error('Cannot confirm the original account')
      await original.remove(source.Id)
      if (!sameSession() || page.gen !== gen) return
      // A pick still needs eviction when a different pick has taken focus.
      if (actTarget) onDeleted(source.Id)
      else if (!page.actTarget) onDeleted()
    },
  }
}
