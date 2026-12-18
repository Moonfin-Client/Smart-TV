// Which slot each key of a moving window draws in, so a list drawn by slot hands a key coming in the
// nodes of one that left. `slots` is the last answer, `wanted` is [{ key, sort }], and a slot only
// goes to a key of its own sort. A slot that left stays parked with its key, up to `keep` of them, so
// going back finds it as it was. The last `spare` parked aren't handed on, and neither is a key
// `held(key)` keeps. `gone(key)` drops a key.
export const assignSlots = (slots, wanted, { keep = 0, spare = 0, held, gone } = {}) => {
  const has = {}
  slots.forEach((s) => (has[s.key] = s))
  const want = {}
  wanted.forEach((w) => (want[w.key] = true))
  // The ones that just left come first, the longest parked last.
  const parked = slots.filter((s) => !want[s.key] && !(gone && gone(s.key)))
  let next = slots.next || 0
  const out = wanted.map((w) => {
    const had = has[w.key]
    if (had) return had.sort === w.sort ? had : { ...had, sort: w.sort }
    for (let i = parked.length - 1; parked.length > spare && i >= 0; i--) {
      if (parked[i].sort !== w.sort || (held && held(parked[i].key))) continue
      return { ...w, id: parked.splice(i, 1)[0].id }
    }
    return { ...w, id: next++ }
  })
  const all = out.concat(parked.slice(0, keep))
  all.next = next
  return all
}
