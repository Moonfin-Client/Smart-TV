import { createMemo } from 'solid-js'

const LEADS = ['resume', 'play', 'seerrRequest', 'seerrCancel', 'seerrRequest4k', 'seerrCancel4k']

// Where the focused button or tab sits once the list around it has changed.
export const retainedIndex = (list, before, index) => {
  const was = before && before[index]
  // Resume, Play and Request (or Cancel Request) come in front of what's there once a resume point, a playlist's entries or
  // Seerr's answer loads, and focus on the first button goes to them.
  if (index === 0 && list[0] && LEADS.includes(list[0].id)) return 0
  const at = was ? list.findIndex((item) => item.id === was.id) : -1
  return at >= 0 ? at : Math.max(0, Math.min(index, list.length - 1))
}

// Keyed lists for layouts that run again on every paint: `<For>` runs over the keys, and each node
// reads its entry by key, so an entry that stays keeps its node and only the props
// that changed are set again. `list` is an accessor of [{ k, ... }]. An entry on its way out can read
// once more before its node goes, and gets `gone` then.
export const byKey = (list, gone) => {
  const map = createMemo(() => {
    const m = {}
    ;(list() || []).forEach((x) => (m[x.k] = x))
    return m
  })
  const keys = createMemo(() => (list() || []).map((x) => x.k))
  return { keys, at: (k) => map()[k] || gone }
}
