// A row of chips [{ w }] at the right of a [colW] column, each with [gap] of margin on its left:
// { items (with off, the chip's x in the box, and i), boxX, boxW, max }. Chips that don't fit start
// at the column's left, and max is how far they scroll.
export const chipRowLayout = (list, colW, gap) => {
  let end = 0
  const items = list.map((c, i) => {
    const off = end + gap
    end = off + c.w
    return { ...c, off, i }
  })
  const boxW = Math.min(end, colW)
  return { items, boxX: colW - boxW, boxW, max: Math.max(0, end - colW) }
}

// Which items [{ x, w }] of a row show in [room], whole ones only: { first, last }. The row starts at
// [first] and moves only as far as showing the item at [at] takes, or back to fill room left at its end.
export const wholeItems = (items, first, at, room) => {
  const fits = (a, b) => items[b].x + items[b].w - items[a].x <= room
  first = Math.min(first, at)
  while (first < at && !fits(first, at)) first++
  let last = at
  while (last < items.length - 1 && fits(first, last + 1)) last++
  while (first > 0 && fits(first - 1, items.length - 1)) first--
  return { first, last }
}
