import { For, createEffect, createMemo, createSignal, on, onCleanup } from 'solid-js'
import { cssShift, themeSpacing, uiFont } from '../../../ui/text.js'
import { hex } from '../../../ui/color.js'
import { theme } from '../../../ui/theme.js'
import { highMs, perfTier } from '../../../ui/tier.js'
import { tx } from '../../../ui/fx.js'
import { pointerFocus } from '../../../app/pointer.js'
import { wa } from '../frost/layout.js'
import { BULB_DIM, BULB_LIT, bulbAlpha, bulbPoints } from './marqueeRules.js'
import { BULB_R, TAB_FONT, TAB_H, TAB_R, bulbRing, tabsLayout } from './layout.js'

// Marquee's tab bar is a pill of tabs over the title, with the picked one lit by a ring of bulbs. The
// ring is one image baked per size. On the high tier its bulbs are drawn one by one so a chase can run
// around once as a tab is picked, and for as long as `loading` holds.
//
// Props: `tabs` [{id, label}], `selected` (an id), `loading`, `tokens`, `x`, `y`, `maxW`. Calls
// onTabSelect(id) on Enter and onTabsEdge(dir) for Up, Down, and Left off the first tab. Its node
// has showSelected(), which moves focus onto the picked tab.
const LAP_MS = 450

export default function MarqueeTabs(props) {
  const [cur, setCur] = createSignal(0)
  const [focused, setFocused] = createSignal(false)
  const [head, setHead] = createSignal(-1)
  const [chasing, setChasing] = createSignal(false)
  const tabs = () => props.tabs || []
  const t = () => props.tokens || {}
  const at = () => Math.max(0, tabs().findIndex((x) => x.id === props.selected))
  const laid = createMemo(() => tabsLayout(tabs(), props.maxW || 1600, focused() ? cur() : at()))
  const lit = () => laid().placed[at()]
  const square = () => Boolean(t().isPixel)
  const bulbColor = () => t().focus || '#00a4dcff'
  const points = createMemo(() => {
    const p = lit()
    return p ? bulbPoints(p.w, TAB_H, TAB_R) : []
  })
  const ring = () => {
    const p = lit()
    return p ? bulbRing(p.w, TAB_H, square() ? 0 : TAB_R, bulbColor(), square()) : ''
  }
  const bar = () => {
    const th = theme()
    return wa(th.onSurface, th.isGlass ? 0.12 : 0.08)
  }
  const ink = (on) => wa(theme().onSurface, on ? 1 : 0.72)
  const pillFill = () => (theme().isLight ? wa(theme().onSurface, 0.12) : '#ffffff2e')

  let frame = 0
  let started = 0
  const stop = () => {
    if (frame) cancelAnimationFrame(frame)
    frame = 0
  }
  const tick = (now) => {
    const n = points().length
    if (!n) return stop()
    if (!started) started = now
    const laps = (now - started) / LAP_MS
    if (!props.loading && laps >= 1) {
      setChasing(false)
      setHead(-1)
      frame = 0
      return
    }
    setChasing(Boolean(props.loading))
    setHead(laps * n)
    frame = requestAnimationFrame(tick)
  }
  const chase = () => {
    if (perfTier() !== 'high' || typeof requestAnimationFrame !== 'function') return
    stop()
    started = 0
    frame = requestAnimationFrame(tick)
  }
  createEffect(on(() => props.selected, chase, { defer: true }))
  createEffect(on(() => props.loading, (l) => l && chase()))
  onCleanup(stop)

  const bulbsLive = () => head() >= 0 && perfTier() === 'high'
  const bulbLook = (i) => (bulbsLive() ? bulbAlpha(i, head(), points().length, chasing()) : { alpha: BULB_LIT, head: false })

  createEffect(
    on(tabs, (list) => {
      if (cur() >= list.length) setCur(Math.max(0, list.length - 1))
    }),
  )

  return (
    <view
      pointerItems={() => laid().placed.map((p) => ({ ...p, x: p.x - laid().shift, y: 0, h: TAB_H }))}
      onPointerItem={(p, i, n) => {
        pointerFocus(n)
        if (cur() !== i) setCur(i)
      }}
      ref={(n) => {
        n.showSelected = () => setCur(at())
        if (props.ref) props.ref(n)
      }}
      x={props.x || 0}
      y={props.y || 0}
      width={laid().w}
      height={TAB_H}
      onFocusChanged={(has) => {
        if (has && !focused()) setCur(at())
        setFocused(has)
      }}
      onUp={() => {
        if (props.onTabsEdge) props.onTabsEdge('up')
        return true
      }}
      onDown={() => {
        if (props.onTabsEdge) props.onTabsEdge('down')
        return true
      }}
      onLeft={() => {
        if (cur() > 0) setCur(cur() - 1)
        else if (props.onTabsEdge) props.onTabsEdge('left')
        return true
      }}
      onRight={() => {
        if (cur() < tabs().length - 1) setCur(cur() + 1)
        return true
      }}
      onEnter={() => {
        const tab = tabs()[cur()]
        if (tab && props.onTabSelect) props.onTabSelect(tab.id)
        return true
      }}
    >
      <view width={laid().w} height={TAB_H} borderRadius={square() ? 0 : TAB_R} color={wa(theme().page, 0.7)} />
      <view width={laid().w} height={TAB_H} borderRadius={square() ? 0 : TAB_R} color={bar()} />
      <view
        alpha={theme().isGlass ? 1 : 0}
        width={laid().w}
        height={TAB_H}
        borderRadius={square() ? 0 : TAB_R}
        color="#00000000"
        border={{ width: 1.5, color: hex('#ffffff2e') }}
      />
      <view width={laid().w} height={TAB_H} clipping>
        <view transition={tx({ x: { duration: highMs(220), easing: 'ease-out' } })} x={-laid().shift} width={laid().total} height={TAB_H}>
          <For each={laid().placed}>
            {(p, i) => {
              const on = () => focused() && cur() === i()
              const picked = () => p.id === props.selected
              return (
                <view x={p.x} width={p.w} height={TAB_H}>
                  <view alpha={on() || picked() ? 1 : 0} width={p.w} height={TAB_H} borderRadius={square() ? 0 : TAB_R} color={pillFill()} />
                  <view
                    alpha={on() ? 1 : 0}
                    width={p.w}
                    height={TAB_H}
                    borderRadius={square() ? 0 : TAB_R}
                    color="#00000000"
                    border={{ width: 2.25, color: hex(bulbColor()) }}
                  />
                  <text
                    x={0}
                    y={(TAB_H - 27) / 2 + cssShift(TAB_FONT)}
                    maxWidth={p.w}
                    textAlign="center"
                    contain="width"
                    fontFamily={uiFont(picked() ? 'bold' : 'medium')}
                    fontSize={TAB_FONT}
                    lineHeight={27}
                    letterSpacing={themeSpacing()}
                    maxLines={1}
                    color={ink(on() || picked())}
                  >
                    {p.label}
                  </text>
                </view>
              )
            }}
          </For>
          <view x={lit() ? lit().x : 0} width={lit() ? lit().w : 0} height={TAB_H} alpha={props.loading && !bulbsLive() ? 0.5 : 1}>
            <view alpha={bulbsLive() ? 0 : 1} width={lit() ? lit().w : 0} height={TAB_H} src={ring() || undefined} />
            <For each={bulbsLive() ? points() : []}>
              {(pt, i) => {
                const look = () => bulbLook(i())
                const r = () => (look().head ? BULB_R * 1.4 : BULB_R)
                return (
                  <view
                    x={pt.x - r()}
                    y={pt.y - r()}
                    width={r() * 2}
                    height={r() * 2}
                    borderRadius={square() ? 0 : r()}
                    alpha={look().alpha}
                    color={look().alpha <= BULB_DIM ? wa(bulbColor(), 0.6) : bulbColor()}
                  />
                )
              }}
            </For>
          </view>
        </view>
      </view>
    </view>
  )
}
