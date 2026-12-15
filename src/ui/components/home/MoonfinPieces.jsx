import { Index, createEffect, createMemo, createSignal, on, untrack } from 'solid-js'
import Frost from './Frost.jsx'
import { cssShift, fontFor, themeSpacing, uiFont } from '../../text.js'
import { theme } from '../../theme.js'
import * as settings from '../../../state/settings.js'
import { panelColor } from './featured.js'
import { glowOf, metaParts, shade } from './barKit.js'
import { tx } from '../../fx.js'

// The Moonfin bar's own pieces, which FeaturedBar.jsx draws and a theme's tree with the moonfin look
// draws too (TreeBar.jsx). A tree with the aya look draws its facts line as well (TreePieces.jsx).

const EMPTY = {}
export const SHIFT = { title: cssShift(41), meta: cssShift(17), overview: cssShift(20) }
const FADE = { alpha: { duration: 250, easing: 'ease' } }

// The info box w by h, at sx, sy on screen: the theme's focus glow, the frosted backdrop behind it,
// its fill and the theme's card border. A playing trailer (active) takes the glow and the fill away,
// and ms times the box's resize.
export function MoonfinBox(props) {
  const cfg = createMemo(() => {
    settings.all()
    const t = theme()
    return {
      // The pixel theme squares the box.
      radius: t.isPixel ? 0 : 16,
      fill: panelColor(),
      border: shade(t.cardBorder),
      glowA: glowOf(t.focusGlow[0]),
      glowB: glowOf(t.focusGlow[1]),
    }
  })
  const timed = () => (props.ms ? { duration: props.ms, easing: 'ease' } : undefined)
  const sized = () => ({ width: timed(), height: timed() })
  return (
    <view>
      <view
        transition={tx(sized())}
        width={props.w}
        height={props.h}
        borderRadius={cfg().radius}
        color="#00000000"
        shadow={cfg().glowB.shadow}
        alpha={!props.active && cfg().glowB.on ? 1 : 0}
      />
      <view
        transition={tx(sized())}
        width={props.w}
        height={props.h}
        borderRadius={cfg().radius}
        color="#00000000"
        shadow={cfg().glowA.shadow}
        alpha={!props.active && cfg().glowA.on ? 1 : 0}
      />
      <Frost img={props.frost} sx={props.sx} sy={props.sy} fw={props.w} fh={props.h} radius={cfg().radius} ms={props.ms} />
      <view
        transition={tx({ ...sized(), ...FADE })}
        width={props.w}
        height={props.h}
        borderRadius={cfg().radius}
        color={cfg().fill}
        alpha={props.active ? 0 : 1}
      />
      <view transition={tx(sized())} width={props.w} height={props.h} borderRadius={cfg().radius} color="#00000000" border={cfg().border} />
    </view>
  )
}

// The facts line laid out from the width each text draws at, widthOf(text, size), on a line h tall. A
// badge keeps 7px and a 1px border either side, and a dot sits 9px out from the items around it.
export const metaRow = (parts, widthOf, bulletW, h) => {
  let x = 0
  const items = parts.map((p, i) => {
    const last = i === parts.length - 1
    const size = p.badge ? 16 : 17
    const w = widthOf(p.text, size)
    const out = {
      text: p.text, font: fontFor(p.text, 'bold'), badge: !!p.badge, size, sep: last ? '' : '•', bx: x, bw: w + 16,
      x: p.badge ? x + 8 : x, y: (p.badge ? 2 : h / 2 - 16.5) + cssShift(size),
    }
    x += p.badge ? w + 16 : w
    out.sx = x + 9
    if (!last) x += 18 + bulletW
    return out
  })
  return { items, w: x }
}

// The facts line at x, y: the year, the rating in its badge, the runtime and the genres, dots between
// them. It tells its holder how wide it drew through onWidth(w). `items` are the bar's slides, and it
// keeps measured widths only for their texts.
export function MoonfinMeta(props) {
  const [metaW, setMetaW] = createSignal({})
  const [bulletW, setBulletW] = createSignal(9)
  const cfg = createMemo(() => {
    settings.all()
    const t = theme()
    return {
      spacing: themeSpacing(),
      bold: uiFont('bold'),
      text: t.accentTitles ? t.accentSecondary : t.os(0.9),
      sep: t.os(0.5),
      badgeBorder: shade({ w: 1, color: t.os(0.4) }),
    }
  })
  const item = () => props.item || EMPTY
  const metaH = () => (item().OfficialRating ? 37 : 33)
  const parts = createMemo(() => metaParts(item()))
  // New slides drop the widths measured for texts none of them show, so they don't pile up as Home
  // reloads the bar.
  createEffect(
    on(
      () => props.items,
      (items) => {
        const known = untrack(metaW)
        const kept = {}
        for (const it of items || []) {
          for (const p of metaParts(it || EMPTY)) if (known[p.text]) kept[p.text] = known[p.text]
        }
        setMetaW(kept)
      },
      { defer: true },
    ),
  )
  const row = createMemo(() => {
    const widths = metaW()
    return metaRow(parts(), (text) => widths[text] || 0, bulletW(), metaH())
  })
  createEffect(() => props.onWidth && props.onWidth(row().w))
  return (
    <view x={props.x} y={props.y}>
      <view>
        <Index each={row().items}>
          {(m) => (
            <view x={m().bx} width={m().bw} height={37} borderRadius={4} color="#00000000" border={cfg().badgeBorder} alpha={m().badge ? 1 : 0} />
          )}
        </Index>
      </view>
      <view>
        <Index each={row().items}>
          {(m) => (
            <text
              x={m().x}
              y={m().y}
              fontFamily={m().font}
              fontSize={m().size}
              lineHeight={33}
              letterSpacing={cfg().spacing}
              color={cfg().text}
              onEvent={{
                loaded: (_, e) => {
                  const w = e && e.dimensions && e.dimensions.w
                  const text = untrack(m).text
                  if (w && untrack(metaW)[text] !== w) setMetaW({ ...untrack(metaW), [text]: w })
                },
              }}
            >
              {m().text}
            </text>
          )}
        </Index>
      </view>
      <view>
        <Index each={row().items}>
          {(m) => (
            <text
              x={m().sx}
              y={metaH() / 2 - 16.5 + SHIFT.meta}
              fontFamily={cfg().bold}
              fontSize={17}
              lineHeight={33}
              letterSpacing={cfg().spacing}
              color={cfg().sep}
              onEvent={{
                loaded: (_, e) => {
                  const w = e && e.dimensions && e.dimensions.w
                  if (w > 1 && w !== untrack(bulletW)) setBulletW(w)
                },
              }}
            >
              {m().sep}
            </text>
          )}
        </Index>
      </view>
    </view>
  )
}
