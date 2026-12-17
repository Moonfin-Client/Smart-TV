// A Details grid's columns: as many as fit when a card may shrink to 90% of its usual width, each
// card then as wide as the row allows but never wider than usual. Whole pixels, so the cards of a
// row sit on whole steps. `scale` is the card's size against the usual one.
export const gridColumns = (width, cardW, gap) => {
  const cols = Math.max(1, Math.floor((width + gap) / (cardW * 0.9 + gap)))
  const w = Math.min(cardW, Math.floor((width - gap * (cols - 1)) / cols))
  return { cols, w, scale: w / cardW }
}
