// Notification History: what the server sent this user, newest first. Opening it marks them read,
// and a press opens what the notification was about.
import $L from '../../../services/i18n.js'
import * as seerrApi from '../../../services/seerrApi.js'
import { getApiKey, getServerUrl } from '../../../services/jellyfinApi.js'
import { router } from '../../../app/router.js'
import { shellApp } from '../../../state/shell/shellState.js'
import { localeDate } from '../../../utils/dateFormat.js'
import { uiLocale } from '../../../utils/uiLocale.js'
import { navEntry } from '../schemaEntries.js'

export const SCREENS = {}

const ICONS = {
  request: 'playlist_add',
  requestAutoApproved: 'playlist_add',
  requestApproved: 'library_add',
  requestAvailable: 'library_add',
  requestDeclined: 'playlist_add',
  requestFailed: 'report_problem_outlined',
  stuckDownload: 'timer_outlined',
  issueCreated: 'report_problem_outlined',
  issueComment: 'report_problem_outlined',
  issueResolved: 'report_problem_outlined',
  issueReopened: 'report_problem_outlined',
  newMedia: 'new_releases_outlined',
  newMediaSummary: 'new_releases_outlined',
  calendar: 'event_outlined',
  message: 'forum',
  watchParty: 'groups',
  recording: 'event_available_outlined',
  recordingFailed: 'event_available_outlined',
}

// The plugin's routes on the TV: /item/<id>, /seerr/media/<tmdb>?mediaType=, /seerr/requests?tab=
// and messages. Anything else, like a test, opens nothing.
export const openNotificationRoute = (route) => {
  const [path, query = ''] = String(route || '').split('?')
  const item = /^\/item\/([^/]+)$/.exec(path)
  if (item) return router.to(`/details/${item[1]}`)
  const media = /^\/seerr\/media\/(\d+)$/.exec(path)
  if (media) return router.to(`/seerr/item/${/(^|&)mediaType=tv(&|$)/.test(query) ? 'tv' : 'movie'}/${media[1]}`)
  if (path === '/seerr/requests') return router.to('/seerr/requests', { tab: /(^|&)tab=issues(&|$)/.test(query) ? 'issues' : 'requests' })
  if (path === 'messages' && shellApp()) shellApp().openMessages()
  return false
}

const formatWhen = (iso) => {
  const date = new Date(iso)
  if (!iso || isNaN(date)) return ''
  return `${localeDate(date, { month: 'short', day: 'numeric' })} ${date.toLocaleTimeString(uiLocale(), { hour: 'numeric', minute: '2-digit' })}`
}

const load = async (page, view) => {
  const shown = view.shown
  try {
    const history = await seerrApi.getMoonfinNotificationHistory(getServerUrl(), getApiKey())
    shown.items = history && Array.isArray(history.items) ? history.items : []
    shown.unread = (history && history.unreadCount) || 0
  } catch (e) {
    shown.items = []
    shown.failed = true
  }
  page.refresh()
  if (page.current === view) page.focusList(null)
  if (!shown.unread) return
  seerrApi
    .markMoonfinNotificationsRead(getServerUrl(), getApiKey())
    .then(() => {
      if (page._ctxData) page._ctxData.notificationUnread = 0
      page.refresh()
    })
    .catch(() => {})
}

const clear = (page, view) => {
  seerrApi
    .clearMoonfinNotificationHistory(getServerUrl(), getApiKey())
    .then(() => {
      view.shown.items = []
      page.refresh()
      if (page.current === view) page.focusList(null)
    })
    .catch(() => {})
}

SCREENS.notificationHistory = {
  title: () => $L('Notification History'),
  entries: (page, view) => {
    if (!view.shown) {
      view.shown = { items: null, unread: 0, failed: false }
      load(page, view)
    }
    const { items, unread, failed } = view.shown
    if (!items) return [{ type: 'text', k: 'loading', text: $L('Loading...') }]
    if (failed) return [{ type: 'text', k: 'failed', text: $L("Notifications couldn't be loaded") }]
    if (!items.length) return [{ type: 'text', k: 'empty', text: $L('No notifications yet') }]
    // The first ones were unread when the screen opened, so they still stand out after it marks them read.
    const out = items.map((item, i) => ({
      type: 'card',
      sid: 'notification-' + i,
      title: item.title || '',
      three: !!item.body,
      sub: item.body || '',
      subTone: 'desc',
      icon: ICONS[item.category] || 'notifications_active',
      iconStyle: 'tile',
      trail: 'bubble',
      bubble: i < unread ? $L('New') : formatWhen(item.createdUtc),
      press: () => openNotificationRoute(item.route),
    }))
    out.push(navEntry('notification-clear', $L('Clear History'), '', 'delete_outline', { trail: 'none', press: (pg) => clear(pg, view) }))
    return out
  },
}
