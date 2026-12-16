// The scroll that keeps the focused row where it is on screen when late sections land above it.
export const anchoredScroll = (id, before, after, scroll) =>
  before[id] && after[id] ? scroll + after[id].y - before[id].y : scroll

// A rail keeps its slot from one layout to the next, so a row that lands around it doesn't take its
// slot, and with it the rail's card and focus. Each pass opens with begin(), asks slot(id) for every
// rail it draws and clears the slots rest(rails) returns.
export const railSlots = () => {
  let held = {}
  let used = {}
  const taken = (at) => Object.keys(used).some((id) => used[id] === at)
  const saved = (at) => Object.keys(held).some((id) => held[id] === at && used[id] == null)
  const begin = () => {
    used = {}
  }
  const slot = (id) => {
    if (used[id] != null) return used[id]
    let at = held[id]
    if (at == null || taken(at)) {
      at = 0
      while (taken(at) || saved(at)) at++
    }
    used[id] = at
    return at
  }
  const rest = (rails) => {
    held = used
    const on = Object.keys(used).map((id) => used[id])
    return Array.from({ length: rails.length }, (_, i) => i).filter((i) => rails[i] && on.indexOf(i) < 0)
  }
  return { begin, slot, rest }
}
