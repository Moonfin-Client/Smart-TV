import { api, getApiKey, getServerUrl } from '../../services/jellyfinApi.js'

// Keep the client and item the viewer saw, even if the page changes while the dialog is open.
// Only the signed-in client can change servers in place.
export const deleteAction = ({ api: client, srv, token }, { Id, _serverUrl, _serverId, _serverAccessToken }) => async () => {
  if ((_serverUrl && _serverUrl !== srv) || (_serverAccessToken && _serverAccessToken !== token)) {
    throw new Error('Item does not belong to this server session')
  }
  if (client === api && (_serverUrl || _serverId || _serverAccessToken || srv !== getServerUrl() || token !== getApiKey())) {
    throw new Error('Cannot confirm the original server')
  }
  return client.deleteItem(Id)
}
