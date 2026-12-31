import { Index, createEffect, createMemo, createSignal, on } from 'solid-js'
import { cssShift, themeSpacing, uiFont } from '../../../ui/text.js'
import { theme } from '../../../ui/theme.js'
import { useLit } from '../../../ui/components/previews/bleed.js'
import { highMs } from '../../../ui/tier.js'
import { holdPress } from '../../../utils/longPress.js'
import { tx } from '../../../ui/fx.js'
import { pointerFocus } from '../../../app/pointer.js'
import { retainedIndex } from '../../../ui/components/details/keyed.js'
import { wa } from '../frost/layout.js'
import { STRIP_H, TICKET, stripLayout } from './layout.js'

// Marquee's strip shows Play as a ticket, with its label then a perforation and the stub (the runtime,
// the episode or how far through a collection), followed by icon tiles and More.
//
// Props: `buttons` [{id, icon, label, active, long}], `ticket` (the first button is the ticket),
// `stub`, `waiting` (the strip is for a pick still loading, so it dims and takes no presses),
// `tokens`, `x`, `y`. Calls onAction(id), onActionLong(id) and onStripEdge(dir) for Up, Down, and
// Left off the first button. Its node has selectFirst() and width().
const DOTS = [0, 1, 2, 3]

export default function MarqueeStrip(props) {
  const [cur, setCur] = createSignal(0)
  const [focused, setFocused] = createSignal(useLit())
  const buttons = () => props.buttons || []
  const laid = createMemo(() => stripLayout(buttons(), { ticket: props.ticket, stub: props.stub }))
  const t = () => props.tokens || {}
  const sq = (r) => (t().isPixel ? 0 : r)
  const bar = () => wa(theme().onSurface, theme().isGlass ? 0.12 : 0.08)
  const ms = () => highMs(180)

  createEffect(
    on(buttons, (list, before) => {
      setCur(retainedIndex(list, before, cur()))
    }),
  )

  const edge = (dir) => {
    if (props.onStripEdge) props.onStripEdge(dir)
    return true
  }
  const press = (b) => !props.waiting && props.onAction && props.onAction(b.id)
  const hold = holdPress()

  return (
    <view
      pointerItems={() => laid().placed.map((p) => ({ ...p, y: 0 }))}
      onPointerItem={(p, i, n) => {
        pointerFocus(n)
        if (cur() !== i) setCur(i)
      }}
      ref={(n) => {
        n.selectFirst = () => setCur(0)
        n.width = () => laid().w
        if (props.ref) props.ref(n)
      }}
      x={props.x || 0}
      y={props.y || 0}
      width={laid().w}
      height={STRIP_H}
      alpha={props.waiting ? 0.45 : 1}
      onFocusChanged={(has) => {
        setFocused(has)
        if (!has) hold.cancel()
      }}
      onUp={() => edge('up')}
      onDown={() => edge('down')}
      onLeft={() => {
        if (cur() > 0) setCur(cur() - 1)
        else edge('left')
        return true
      }}
      onRight={() => {
        if (cur() < buttons().length - 1) setCur(cur() + 1)
        return true
      }}
      onEnter={() => {
        const b = buttons()[cur()]
        if (!b || props.waiting) return true
        if (!b.long) {
          press(b)
          return true
        }
        // Play and Resume open Advanced Playback when held, so they act on release.
        hold.start(b, () => props.onActionLong && props.onActionLong(b.id))
        return true
      }}
      onMenu={() => {
        const b = buttons()[cur()]
        if (!b || !b.long || props.waiting || !props.onActionLong) return false
        props.onActionLong(b.id)
        return true
      }}
      onEnterRelease={() => hold.end((b) => press(b))}
    >
      <Index each={laid().placed}>
        {(p, i) => {
          const on = () => focused() && cur() === i
          const b = () => p().b
          const fill = () => (on() ? theme().buttonFocused : p().ticket ? wa(theme().buttonFocused, 0.3) : bar())
          const ink = () => {
            if (on()) return theme().onButtonFocused
            if (!p().ticket && b().active) return b().id === 'favorite' ? '#ff375fff' : theme().accent
            return theme().onSurface
          }
          return (
            <view
              transition={tx({ scale: { duration: ms() } })}
              x={p().x}
              width={p().w}
              height={STRIP_H}
              pivot={0.5}
              scale={on() ? (p().ticket ? 1.06 : 1.1) : 1}
            >
              <view alpha={p().ticket ? 0 : 1} width={p().w} height={STRIP_H} borderRadius={sq(18)} color={fill()} />
              <view alpha={p().ticket ? 1 : 0} width={p().w} height={STRIP_H} borderRadius={sq(TICKET.r)} color={bar()} />
              <view alpha={p().ticket ? 1 : 0} width={p().w} height={STRIP_H} borderRadius={sq(TICKET.r)} color={fill()} />
              <view
                x={p().ticket ? 15 : (p().w - 30) / 2}
                y={p().ticket ? (STRIP_H - TICKET.glyph) / 2 : (STRIP_H - 30) / 2}
                width={p().ticket ? TICKET.glyph : 30}
                height={p().ticket ? TICKET.glyph : 30}
                src={`icons/d/${b().icon}.webp`}
                color={ink()}
              />
              <text
                alpha={p().ticket ? 1 : 0}
                x={15 + TICKET.glyph + 9}
                y={(STRIP_H - 26) / 2 + cssShift(TICKET.label)}
                fontFamily={uiFont('bold')}
                fontSize={TICKET.label}
                lineHeight={26}
                letterSpacing={themeSpacing()}
                maxWidth={Math.max(1, p().labelW)}
                maxLines={1}
                color={ink()}
              >
                {p().ticket ? b().label : ''}
              </text>
              <StubPart show={p().ticket && p().stubW > 0} w={p().w} stubW={p().stubW} stub={props.stub || ''} ink={ink()} />
            </view>
          )
        }}
      </Index>
    </view>
  )
}

function StubPart(props) {
  const stubW = () => 18 + props.stubW + 18
  return (
    <view alpha={props.show ? 1 : 0} x={props.w - stubW() - 4.5} width={stubW() + 4.5} height={STRIP_H}>
      {DOTS.map((d) => (
        <view x={0} y={(STRIP_H - 42) / 2 + d * 12.5} width={4.5} height={4.5} borderRadius={2.25} color={wa(props.ink, 0.5)} />
      ))}
      <text
        x={4.5 + 18}
        y={(STRIP_H - 22) / 2 + cssShift(TICKET.stub)}
        fontFamily={uiFont('bold')}
        fontSize={TICKET.stub}
        lineHeight={22}
        letterSpacing={themeSpacing()}
        maxWidth={Math.max(1, props.stubW)}
        maxLines={1}
        color={wa(props.ink, 0.85)}
      >
        {props.stub}
      </text>
    </view>
  )
}
