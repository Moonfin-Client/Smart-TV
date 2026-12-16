import { createMemo } from 'solid-js'

// Where the focused button or tab sits once the list around it has changed.
export const retainedIndex = (list, before, index) => {
  const was = before && before[index]
  // Resume and Play come in front of what's there once a resume point or a playlist's entries load,
  // and focus on the first button goes to them.
  if (index === 0 && list[0] && (list[0].id === 'resume' || list[0].id === 'play')) return 0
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
