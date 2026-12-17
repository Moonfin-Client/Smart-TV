// The avatar pack from Moonbase: whether this user may pick from it, the pack itself, and setting a picked avatar as
// the signed-in user's own picture through the media server's normal API.
import { api, getApiKey, getServerType, getServerUrl } from '../services/jellyfinApi.js'
import { moonbaseAssetUrl, moonbaseEndpoint } from '../services/moonbaseEndpoint.js'
import { platformFetch } from '../services/secureFetch.js'
import * as multiServerManager from '../services/multiServerManager.js'
import { avatarGroups, canChooseAvatar, isUsableWebpBase64 } from '../utils/avatarPack.js'
import { isVega, isXbox } from '../platform.js'
import { checkSeerr } from './seerr.js'
import { readUser } from './auth.js'
import { getStore } from './store.js'

const TIMEOUT_MS = 15000

export const avatarsAvailable = async () => {
  const { pluginInfo } = await checkSeerr()
  return canChooseAvatar({ ping: pluginInfo, serverType: getServerType(), user: getStore().user, shellRelay: isVega() || isXbox() })
}

// Through the platform's fetch, so a Let's Encrypt server on an old webOS TV still answers through its text-only proxy.
const moonbaseText = async (path) => {
  const endpoint = await moonbaseEndpoint(getServerUrl(), getApiKey(), getServerType())
  if (!endpoint) throw new Error('This server has no Moonbase')
  const res = await (endpoint.fetch || platformFetch)(`${endpoint.base}${path}`, { headers: endpoint.headers }, TIMEOUT_MS)
  if (!res.ok) throw new Error(`Moonbase answered ${res.status}`)
  return res.text()
}

export const loadAvatarPack = async () => avatarGroups(JSON.parse(await moonbaseText('/Moonfin/Avatars')))

const avatarPath = (id, version, tail) => `/Moonfin/Avatars/${encodeURIComponent(id)}${tail}?v=${encodeURIComponent(version)}`

export const avatarThumbUrl = (id, version) => moonbaseAssetUrl(getServerUrl(), avatarPath(id, version, '/Thumb'), getApiKey())

// The saved account keeps the new tag too, so the sign-in screen shows the new picture.
const refreshUser = async () => {
  await readUser()
  const tag = getStore().user && getStore().user.PrimaryImageTag
  const active = await multiServerManager.getActiveServer()
  if (tag && active) await multiServerManager.updateServer(active.serverId, null, active.userId, { primaryImageTag: tag })
}

// True once the server has the picture. A failed refresh afterwards doesn't undo that.
export const applyAvatar = async (avatar, version) => {
  try {
    const base64 = (await moonbaseText(avatarPath(avatar.id, version, '/Base64'))).trim()
    if (!isUsableWebpBase64(base64)) throw new Error(`Moonbase sent no usable picture for ${avatar.id}`)
    await api.uploadUserImage(base64, 'image/webp')
  } catch (e) {
    console.warn('[avatars] setting the avatar failed', e)
    return false
  }
  await refreshUser().catch((e) => console.warn('[avatars] reading the user again failed', e))
  return true
}
