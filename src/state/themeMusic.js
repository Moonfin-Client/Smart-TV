// Theme songs, played the way Core's ThemeMusicService plays them: a random theme song of the title
// (the show's for a season or episode), faded in over two seconds to the Theme Music Volume and looped
// when Loop Theme Music is on. Details plays one while it's the page on top, and Home's rows do with
// Theme Music on Home Rows. Whoever started it lets go with releaseThemeMusic, which fades it out, so
// a page opening over another doesn't cut off the song the new page just started. The app going to
// the background stops it, and the song comes back when the app does.
import { api as activeApi, getApiKey, getServerType, getServerUrl, getTokenParam } from '../services/jellyfinApi.js'
import { getApiForItem } from '../services/connectionPool.js'
import { withPlexToken } from '../utils/plexUrls.js'
import { isSeerrOnlyItem } from '../utils/seerrTarget.js'
import { audio as music } from './audioPlayer.js'
import { watchAppVisible } from './browseCache.js'
import * as settings from './settings.js'
import { shell } from './shell/shellState.js'

const TYPES = ['Series', 'Movie', 'Season', 'Episode', 'BoxSet']
const FADE_MS = 2000
const STEP_MS = 50

let el = null
let gen = 0
let fadeTimer = null
// The page that asked, the title the song belongs to and what it was asked with, for coming back
// from the background.
let owner = null
let sourceId = null
let asked = null

const element = () => {
  if (el) return el
  el = document.createElement('audio')
  el.style.display = 'none'
  document.body.appendChild(el)
  return el
}

const target = () => Math.max(0, Math.min(100, Number(settings.get('themeMusicVolume')) || 0)) / 100

// From the volume it's at now, so a fade out that's turned around carries on from there.
const fadeTo = (to, then) => {
  clearInterval(fadeTimer)
  const from = el.volume
  const steps = FADE_MS / STEP_MS
  let step = 0
  fadeTimer = setInterval(() => {
    step++
    el.volume = Math.max(0, Math.min(1, from + ((to - from) * step) / steps))
    if (step < steps) return
    clearInterval(fadeTimer)
    fadeTimer = null
    if (then) then()
  }, STEP_MS)
}

const silence = () => {
  clearInterval(fadeTimer)
  fadeTimer = null
  gen++
  sourceId = null
  if (!el) return
  el.pause()
  el.removeAttribute('src')
  el.load()
}

// The song's stream: Silo hands out a link per play, Plex plays the theme's own path, and Jellyfin
// and Emby stream it as mp3.
const songUrl = async (api, via, ownerId, songId) => {
  if (api.getThemeSongUrl) return api.getThemeSongUrl(ownerId, songId)
  const base = (via && via._serverUrl) || getServerUrl()
  const token = (via && via._serverAccessToken) || getApiKey()
  const type = (via && via._serverType) || getServerType()
  if (type === 'plex') return withPlexToken(base.replace(/\/+$/, '') + songId, token)
  return `${base}/Audio/${encodeURIComponent(songId)}/stream?static=true&audioCodec=mp3&audioBitrate=128000&${getTokenParam(type)}=${encodeURIComponent(token)}`
}

// `server` is the other server's record when the title is from one (Details' props.server).
export const playThemeMusic = async (who, item, server) => {
  owner = who
  asked = { item, server }
  if (!settings.get('themeMusicEnabled') || (music.active && music.playing) || shell.timesUp) return
  // There's no theme song for a title the server has never heard of.
  if (!item || isSeerrOnlyItem(item) || TYPES.indexOf(item.Type) < 0) return releaseThemeMusic(who)
  const id = (item.Type === 'Episode' || item.Type === 'Season') && item.SeriesId ? item.SeriesId : item.Id
  if (id === sourceId && el && el.getAttribute('src')) {
    fadeTo(target())
    return
  }
  silence()
  const my = gen
  sourceId = id
  try {
    const api = getApiForItem(server || item) || activeApi
    const res = await api.getThemeSongs(id)
    const songs = (res && res.Items) || []
    if (my !== gen || !songs.length) return
    const song = songs[Math.floor(Math.random() * songs.length)]
    const url = await songUrl(api, server || item, (res && res.OwnerId) || id, song.Id)
    if (my !== gen || !url) return
    const a = element()
    a.loop = settings.get('themeMusicLoop') !== false
    a.volume = 0
    a.src = url
    const started = a.play()
    if (started && started.catch) started.catch(() => {})
    fadeTo(target())
  } catch (e) {
    console.warn('[themeMusic] no theme song for', id, e && e.message)
  }
}

// Fades out what `who` started. A song another page started since keeps playing.
export const releaseThemeMusic = (who) => {
  if (owner !== who) return
  owner = null
  asked = null
  if (!el || !el.getAttribute('src')) return silence()
  const my = gen
  fadeTo(0, () => my === gen && silence())
}

// Time's up stops whichever page's song is playing, and none starts again while it shows.
export const stopThemeMusic = () => releaseThemeMusic(owner)

watchAppVisible((hidden) => {
  if (hidden) return silence()
  if (owner && asked) playThemeMusic(owner, asked.item, asked.server)
})
