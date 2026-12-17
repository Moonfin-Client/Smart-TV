import { For, Show, createMemo, createSignal, onCleanup, onMount } from 'solid-js'
import { displayFont, displaySpacing, fontFor, hasDisplayFace, themeSpacing, uiFont } from '../../text.js'
import { hex } from '../../color.js'
import { focusMs } from './motion.js'
import { layoutSide } from './sideLayout.js'
import { rgba, theme } from '../../theme.js'
import { keyed } from './pageKit.js'

// The sort and settings sheet the Genres and Favorites screens slide in from the right. Up and Down
// move between rows and Enter calls onSideSelect(row) on the holder. Its node has select(id).
// `themed` gives the Genres sheet the theme's title face, accent titles, text glow and edge-glow fill
// (Favorites has none), and `metrics` ({ titleGap, labelGap, radioH, restInk }) takes Favorites'
// roomier sheet, whose resting options are dimmer.
// shortcut: the sheet's backdrop blur isn't drawn, only its 92 percent tint.
const FOCUSABLE = { radio: 1, setting: 1 }

export default function SidePanel(props) {
  const [cur, setCur] = createSignal(0)
  const [shown, setShown] = createSignal(false)
  const [focused, setFocused] = createSignal(false)
  const ms = focusMs(250)
  const accentOn = () => props.themed && theme().accentTitles
  const placed = createMemo(() => {
    let f = 0
    // Rajdhani's line box makes a radio row 1px taller.
    return layoutSide(props.rows || [], props.metrics, /^neon-body/.test(uiFont('medium')))
      .filter((r) => r.kind !== 'end')
      .map((r, i) => ({
        ...r,
        rk: (r.id || r.kind) + '-' + i,
        fi: FOCUSABLE[r.kind] ? f++ : -1,
        font: r.kind === 'radio' ? fontFor(r.label || '', 'medium') : props.themed && hasDisplayFace() && (r.kind === 'title' || r.kind === 'setting') ? displayFont('bold', r.label || '') : uiFont('bold'),
        valueFont: uiFont(),
        text: r.kind === 'header' || r.kind === 'label' ? String(r.label || '').toUpperCase() : r.label || '',
        isLabel: r.kind === 'header' || r.kind === 'label',
        isTitle: r.kind === 'title',
        isRadio: r.kind === 'radio',
        isSetting: r.kind === 'setting',
      }))
  })
  const focusables = createMemo(() => placed().filter((r) => r.fi >= 0))
  const labels = createMemo(() => placed().filter((r) => r.isLabel || r.isTitle))
  // A pick hands in new rows, so each one is drawn by key and only what changed is set again.
  const labelRows = keyed(labels, (r) => r.rk)
  const optionRows = keyed(focusables, (r) => r.rk)
  onMount(() => {
    const t = setTimeout(() => setShown(true), 16)
    onCleanup(() => clearTimeout(t))
  })
  return (
    <view
      ref={(n) => {
        n.select = (id) => {
          const i = focusables().findIndex((r) => r.id === id)
          if (i >= 0) setCur(i)
        }
        if (props.ref) props.ref(n)
      }}
      width={1920}
      height={1080}
      onFocusChanged={setFocused}
      onUp={() => {
        if (cur() > 0) setCur(cur() - 1)
        return true
      }}
      onDown={() => {
        if (cur() < focusables().length - 1) setCur(cur() + 1)
        return true
      }}
      onLeft={() => true}
      onRight={() => true}
      onEnter={() => {
        const r = focusables()[cur()]
        if (r && props.onSideSelect) props.onSideSelect(r)
        return true
      }}
    >
      <view width={1920} height={1080} color={rgba(theme().scrim, 0.45)} />
      <view x={shown() ? 1475 : 1920} width={445} height={1080} transition={{ x: { duration: ms, easing: 'ease-out' } }}>
        <view width={445} height={1080} color={rgba(theme().surface, 0.92)} />
        <view width={1} height={1080} color={theme().os(0.06)} />
        <view>
          <For each={labelRows.keys()}>
            {(k) => {
              const lb = labelRows.item(k)
              return (
                <text
                  fontFamily={lb().font}
                  fontSize={lb().isTitle ? 28 : lb().kind === 'header' ? 14 : 13}
                  lineHeight={33}
                  x={33}
                  y={lb().y}
                  letterSpacing={lb().isTitle ? (props.themed ? displaySpacing() : 0) : 1}
                  color={lb().isTitle ? (accentOn() ? theme().accent : theme().onSurface) : accentOn() ? theme().accentSecondary : theme().os(0.4)}
                  textShadow={lb().isTitle && props.themed ? theme().titleGlow || undefined : undefined}
                >
                  {lb().text}
                </text>
              )
            }}
          </For>
        </view>
        <view>
          <For each={optionRows.keys()}>
            {(k) => {
              const op = optionRows.item(k)
              const lit = () => focused() && op().fi === cur()
              return (
                <view x={33} y={op().y} width={380} height={op().h} onPointerOver={() => focused() && op().fi >= 0 && op().fi !== cur() && setCur(op().fi)}>
                  <view width={380} height={op().h} borderRadius={8} color={op().selected ? theme().accentA(0.12) : '#00000000'} />
                  <view
                    width={380}
                    height={op().h}
                    borderRadius={8}
                    color={props.themed && theme().edgeGlow ? theme().accentA(0.15) : theme().os(0.1)}
                    border={{ width: 1, color: hex(theme().accent) }}
                    alpha={lit() ? 1 : 0}
                  />
                  <Show when={op().isRadio}>
                    <view x={17} y={(op().h - 22) / 2} width={22} height={22} borderRadius={11} color="#00000000" border={{ width: 1, color: hex(theme().os(0.4)) }} />
                    <Show when={op().selected}>
                      <view x={23} y={(op().h - 22) / 2 + 6} width={10} height={10} borderRadius={5} color={theme().accent} />
                    </Show>
                  </Show>
                  <text
                    fontFamily={op().font}
                    fontSize={op().isRadio ? 18 : 19}
                    x={op().isRadio ? 53 : 17}
                    y={op().isRadio ? (op().h - 22) / 2 : 19}
                    maxWidth={340}
                    maxLines={1}
                    letterSpacing={(props.themed && op().isSetting && displaySpacing()) || themeSpacing()}
                    color={accentOn() && op().isSetting ? theme().accent : op().isRadio && !op().selected && !lit() && props.metrics ? props.metrics.restInk : theme().onSurface}
                    textShadow={props.themed && op().isSetting ? theme().titleGlow || undefined : undefined}
                  >
                    {op().text}
                  </text>
                  <Show when={op().isSetting}>
                    <text fontFamily={op().valueFont} fontSize={16} x={17} y={45} letterSpacing={themeSpacing()} color={accentOn() ? theme().accentSecondary : theme().os(0.55)}>
                      {op().value || ''}
                    </text>
                  </Show>
                </view>
              )
            }}
          </For>
        </view>
      </view>
    </view>
  )
}
