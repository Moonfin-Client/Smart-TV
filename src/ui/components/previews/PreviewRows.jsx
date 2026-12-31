import $L from '../../../services/i18n.js'
import { Show, createEffect, createMemo, on } from 'solid-js'
import { navOnLeft } from '../../theme.js'
import { rowTypesOf } from '../../../utils/homeRowTypes.js'
import HomeRows from '../home/HomeRows.jsx'
import DetailSection from '../home/DetailSection.jsx'
import { homeLook } from '../home/look.js'
import { infoBand, shapeRows } from '../home/rowStack.js'
import { SAMPLE_RATINGS } from './sampleRatings.js'
import { TriedContext } from './tried.js'

// Home's rows with the settings being tried: the real rows and Classic's info area at the TV's 1920
// by 1080, which the preview scales. Props: `s`, `rows` (rowsFor), `focus` (the ring's color),
// `depth` (how far down the display goes), `lit` (the first card as the remote would hold it),
// `firstMargin`, and the `band` a media bar leaves them. onHeld(rect) gets the first card's place.

// Home's own rows, or three rows of the sample titles until they're loaded.
export const rowsFor = (rows, items) => {
  if (rows && rows.length) return rows
  const raw = (items || []).map((item) => item.raw)
  if (!raw.length) return []
  const from = (n) => raw.slice(n).concat(raw.slice(0, n))
  return [
    { key: 'resume', id: 'resume', title: $L('Continue Watching'), items: raw, type: 'landscape' },
    { key: 'latest', id: 'latest', isLatestRow: true, title: $L('Recently Added'), items: from(3), type: 'poster' },
    { key: 'nextup', id: 'nextup', title: $L('Next Up'), items: from(6), type: 'landscape' },
  ]
}

export default function PreviewRows(props) {
  // Kept per row type, and worked out again with each value tried.
  const lookOf = createMemo(
    on([() => props.s, () => props.focus], ([, focus]) => {
      const looks = {}
      return (st) => {
        const k = st.homeRowsStyle + '|' + st.homeRowOverlay
        return looks[k] || (looks[k] = { ...homeLook(st), focus, openMs: 0 })
      }
    }),
  )
  // The rows that reach the display, as shaping them all takes a slow TV a while.
  const shaped = createMemo(() => {
    const types = rowTypesOf(props.s)
    const out = []
    for (let i = 0, y = 0; i < props.rows.length && y < props.depth; i++) {
      out.push(shapeRows([props.rows[i]], props.s, types, lookOf())[0])
      y += out[i].box.h
    }
    return out
  })
  const info = () => !props.band && !!shaped().length && shaped()[0].band
  const band = createMemo(() => {
    const left = navOnLeft(props.s)
    const at = props.band || (info() ? infoBand(left) : { y: left ? 42 : 130, padTop: 0, pin: 0 })
    return { ...at, h: props.depth - at.y }
  })
  createEffect(() => {
    if (!props.onHeld) return
    const row = shaped()[0]
    const card = row && row.cards[0]
    if (!card) return props.onHeld(null)
    const classic = row.look.style === 'classic' || !!row.forceClassic
    props.onHeld({ left: row.look.inset, top: band().y + band().pin + row.box.scrollerY + (classic ? 20 : 10), width: classic ? card.w : card.ew, height: card.h })
  })
  return (
    <TriedContext.Provider value={{ all: () => props.s, ratings: SAMPLE_RATINGS }}>
      <view width={1920} height={props.depth}>
        <Show when={info()}>
          <DetailSection visible left={navOnLeft(props.s)} item={shaped()[0].items[0]} />
        </Show>
        <Show when={shaped().length}>
          <HomeRows rows={shaped()} look={shaped()[0].look} band={band()} firstMargin={props.firstMargin} lit={!!props.lit} still />
        </Show>
      </view>
    </TriedContext.Provider>
  )
}
