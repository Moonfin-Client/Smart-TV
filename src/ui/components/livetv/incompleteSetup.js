import { configureIncompleteRecordings } from '../../../services/incompleteRecordings.js'
import { configureRecordingOwners } from '../../../services/recordingOwners.js'
import { checkSeerr, seerrState } from '../../../state/seerr.js'
import * as settings from '../../../state/settings.js'
import { getStore } from '../../../state/store.js'

// Keeps the incomplete recordings and recording owners services in step with the plugin's ping and
// the signed in user. App runs this at startup and on every user or settings change. The Live TV
// screens run it again as they open, which does nothing unless the plugin's answer came in since.
export const configureIncomplete = (user) => {
  const info = (seerrState() || {}).pluginInfo || null
  const plugin = !!settings.get('useMoonfinPlugin') && !!info
  const key = JSON.stringify([plugin, info && info.incompleteRecordingsSupported, info && info.extendedCompleteShowingsSupported, user && user.Id])
  if (key !== configureIncomplete.last) {
    configureIncomplete.last = key
    configureIncompleteRecordings({
      supported: plugin && info.incompleteRecordingsSupported === true,
      extended: !!info && info.extendedCompleteShowingsSupported === true,
      canManage: !!(user && user.Policy && user.Policy.EnableLiveTvManagement === true),
    })
  }
  const owners = plugin && info.recordingOwnersSupported === true
  const ownersKey = JSON.stringify([owners, user && user.Id])
  if (ownersKey === configureIncomplete.lastOwners) return
  configureIncomplete.lastOwners = ownersKey
  configureRecordingOwners({ supported: owners, reping: repingOwners })
}

// The owner endpoints went away and the service turned itself off, so the plugin is asked again and
// its fresh answer is applied even when it matches the last one.
const repingOwners = () =>
  checkSeerr(true).then(() => {
    configureIncomplete.lastOwners = null
    configureIncomplete(getStore().user)
  })
