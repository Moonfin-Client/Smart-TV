import { api, getApiKey, getServerUrl, getUserId } from '../../services/jellyfinApi.js'

// The item can belong to a different server from the viewer's active session.
// Keep the destination fixed, but revoke confirmation if the viewer switches accounts.
export const deleteAction = (page, { Id, _serverUrl, _serverId, _serverAccessToken }, onDeleted) => {
  const { api: client, srv, token, gen, actTarget } = page
  const server = getServerUrl()
  const user = getUserId()
  const key = getApiKey()
  const sameSession = () => server === getServerUrl() && user === getUserId() && key === getApiKey()

  return async () => {
    if (!sameSession()) throw new Error('The signed-in session changed')
    if ((_serverUrl && _serverUrl !== srv) || (_serverAccessToken && _serverAccessToken !== token)) {
      throw new Error('Item does not belong to this server session')
    }
    if (client === api && (_serverUrl || _serverId || _serverAccessToken || srv !== server || token !== key)) {
      throw new Error('Cannot confirm the original server')
    }
    await client.deleteItem(Id)
    // A later page or Marquee pick must not be closed by this item's reply.
    if (page.gen === gen && page.actTarget === actTarget && sameSession()) onDeleted()
  }
}
