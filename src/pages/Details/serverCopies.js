// What the Server button switches between: every server's copy of the title a page shows, once merged libraries find
// it on two or more servers. The copies a merged card opened with are remembered, and only the servers it left out
// are searched.
import { findCopiesOf } from '../../services/mergedTitleReads.js'
import { serverTags } from '../../services/connectionPool.js'
import { getActiveServer, hasMultipleServers } from '../../services/multiServerManager.js'
import { COPIES_KEY, copiesOf, mergesLibraries, openedCopiesOf, rememberOpenedCopies, titleMatchKeys } from '../../utils/mergedCopies.js'
import { isSeerrOnlyItem } from '../../utils/seerrTarget.js'

// { card, self } for the picker, `card` carrying every copy and `self` the one open, or null. `alive()` says whether
// the page still wants the answer, and an answer it no longer wants isn't remembered.
export const loadServerCopies = async (item, card, settings, alive) => {
  try {
    if (!item || isSeerrOnlyItem(item) || !titleMatchKeys(item).length) return null
    if (!mergesLibraries(settings, await hasMultipleServers())) return null
    // The signed-in server's own item carries no server, so it takes the active one's.
    const active = item._serverUrl ? null : await getActiveServer()
    const self = active ? { ...item, ...serverTags(active) } : item
    if (!self._serverId) return null
    if (card && card.Id === item.Id) rememberOpenedCopies(copiesOf(card))
    const known = openedCopiesOf(self._serverId, self.Id)
    const have = known.length ? known : [self]
    const found = await findCopiesOf(self, have.map((copy) => copy._serverId))
    if (!alive()) return null
    if (found.length) rememberOpenedCopies(have.concat(found))
    const copies = openedCopiesOf(self._serverId, self.Id)
    if (new Set(copies.map((copy) => copy._serverId)).size < 2) return null
    return { card: { ...copies[0], [COPIES_KEY]: copies.slice(1) }, self }
  } catch (e) {
    return null
  }
}
