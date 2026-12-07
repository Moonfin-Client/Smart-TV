import $L from '../../../services/i18n.js'
import { For, createMemo, createSignal } from 'solid-js'
import { fontFor, uiFont } from '../../text.js'
import { theme, rgba } from '../../theme.js'
import { hex } from '../../color.js'
import { highMs } from '../../tier.js'
import { INFO, infoLayout, infoThumb } from './modalLayouts.js'
import { textWidth } from './look.js'
import { tx } from '../../fx.js'

// The Playback Information panel: buildPlaybackInfo's sections over a dim scrim. The list holds
// focus, so Up and Down scroll it 200 at a time, OK closes it and Back is the holder's. The holder
// mounts it, calls open(sections, action), then setSections(sections) once the slower answers come
// in, and hears closePanel(). `action` labels a button under the list, which Down at the list's end
// moves onto and OK presses (onAction()). The renderer sets a line of text a little higher than CSS
// does (the headings excepted), so the text positions carry that back.
const LINE = { header: 27 * 1.17, note: 20 * 1.17, label: 25.7 }
const SHIFT = { header: 0, note: 1.5, label: 1.5 }
const COLOR = () => ({ header: theme().onSurface, note: theme().os(0.54), label: theme().os(0.54) })
const EASE = 'cubic-bezier(0.33, 1, 0.68, 1)'
// The button row under the list: a 20 gap and the 48 button.
const ACTION_H = 68

export default function PlaybackInfo(props) {
  const [sections, setSectionsSig] = createSignal([])
  const [scroll, setScroll] = createSignal(0)
  const [scrollMs, setScrollMs] = createSignal(0)
  const [title, setTitle] = createSignal('')
  const [titleFont, setTitleFont] = createSignal(uiFont('bold'))
  const [action, setAction] = createSignal('')
  const [onButton, setOnButton] = createSignal(false)

  // Only the panel fill follows the theme.
  const fill = () => rgba(theme().surface, 0.9)
  const placed = createMemo(() => {
    const { left, right, h } = infoLayout(sections())
    return {
      h,
      left: left.map((tx) => ({
        ...tx,
        lh: LINE[tx.kind],
        y: tx.y + SHIFT[tx.kind],
        color: COLOR()[tx.kind],
        font: fontFor(tx.text, tx.kind === 'header' ? 'bold' : 'regular'),
      })),
      right: right.map((v) => ({ ...v, font: fontFor(v.text, v.bold ? 'bold' : 'regular') })),
    }
  })
  const actionH = () => (action() ? ACTION_H : 0)
  const listH = () => Math.min(placed().h, INFO.LIST_MAX - actionH())
  const panelH = () => listH() + INFO.CHROME + actionH()
  // Rounded so the centered panel's border lands on whole pixels.
  const panelY = () => Math.round((1080 - panelH()) / 2)
  const thumb = () => infoThumb(scroll(), listH(), placed().h)

  // Slower tiers jump instead of spending frames redrawing the list.
  const scrollBy = (step) => {
    const max = Math.max(0, placed().h - listH())
    if ((step < 0 && onButton()) || (step > 0 && action() && scroll() >= max)) {
      setOnButton(step > 0)
      return true
    }
    setScrollMs(highMs(120))
    setScroll(Math.max(0, Math.min(max, scroll() + step)))
    return true
  }
  const open = (list, label) => {
    setAction(label || '')
    setOnButton(false)
    const heading = $L('Playback Information')
    setTitle(heading)
    setTitleFont(fontFor(heading, 'bold'))
    setScrollMs(0)
    setScroll(0)
    setSectionsSig(list || [])
  }
  const setSections = (list) => {
    setSectionsSig(list || [])
    scrollBy(0)
  }

  return (
    <view
      ref={(n) => {
        n.open = open
        n.setSections = setSections
        if (props.ref) props.ref(n)
      }}
      width={1920}
      height={1080}
      onUp={() => scrollBy(-INFO.STEP)}
      onDown={() => scrollBy(INFO.STEP)}
      onLeft={() => true}
      onRight={() => true}
      onEnter={() => {
        if (onButton()) props.onAction()
        if (props.closePanel) props.closePanel()
        return true
      }}
    >
      <view width={1920} height={1080} color="#0000008a" />
      <view x={493} y={panelY()} width={935} height={panelH()}>
        <view width={935} height={panelH()} borderRadius={33} color={fill()} border={{ width: 1, color: hex(theme().chipBorder.color) }} />
        <text fontFamily={titleFont()} fontSize={33} x={41} y={37} lineHeight={38.61} maxWidth={853} maxLines={1} color={theme().onSurface}>
          {title()}
        </text>
        <view x={1} y={92.61} width={933} height={1} color={theme().os(0.08)} />
        <view x={1} y={106.61} width={933} height={listH()} clipping>
          <view transition={tx({ y: { duration: scrollMs(), easing: EASE } })} y={-scroll()} width={933} height={Math.max(listH(), placed().h)}>
            <view>
              <For each={placed().left}>
                {(tx) => (
                  <text x={27} y={tx.y} fontFamily={tx.font} fontSize={tx.size} lineHeight={tx.lh} maxWidth={879} color={tx.color}>
                    {tx.text}
                  </text>
                )}
              </For>
            </view>
            <view>
              <For each={placed().right}>
                {(v) => (
                  <text
                    x={v.x}
                    y={v.y + 1.5}
                    fontFamily={v.font}
                    fontSize={22}
                    lineHeight={25.7}
                    maxWidth={v.w}
                    contain="width"
                    textAlign="right"
                    color={theme().onSurface}
                  >
                    {v.text}
                  </text>
                )}
              </For>
            </view>
          </view>
        </view>
        <view
          alpha={thumb().h > 0 ? 1 : 0}
          x={921}
          transition={tx({ y: { duration: scrollMs(), easing: EASE } })}
          y={106.61 + thumb().y}
          width={5}
          height={Math.max(1, thumb().h)}
          borderRadius={2.5}
          color={theme().os(0.3)}
        />
        <view
          alpha={action() ? 1 : 0}
          x={27}
          y={106.61 + listH() + 20}
          width={textWidth(action(), 22) + 56}
          height={48}
          borderRadius={24}
          color={onButton() ? theme().buttonFocused : theme().os(0.1)}
          // The Magic Remote's cursor focuses it, and OK then presses it (app/pointer.js).
          onPointerOver={() => setOnButton(true)}
        >
          <text fontFamily={fontFor(action())} fontSize={22} lineHeight={25.7} x={28} y={11} color={onButton() ? theme().onButtonFocused : theme().onSurface}>
            {action()}
          </text>
        </view>
      </view>
    </view>
  )
}
