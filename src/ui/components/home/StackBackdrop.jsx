import { For, createEffect, createMemo, createSignal, onCleanup } from 'solid-js'
import BackdropLayer from '../shell/BackdropLayer.jsx'
import { homeBackdropStyle } from '../../../utils/homeBackdropStyle.js'
import { usePage } from '../../../app/PageStack.jsx'

// The backdrop behind a page of Home's rows. A `hole` cleared for a video under the canvas (the Aya
// bar's frame, a card preview) is drawn around as four bands, with its rounded corners in the page
// color under the scrim. `clear` fades the whole backdrop out. `url` is the picture, and the page's
// settings `s` and `look` give its placement, blur and colors. While the backdrop covers the whole
// screen (no hole, not faded, its page on top), the canvas's clear paints its page color in place
// of a quad (BackdropLayer's `fill`); it waits for a fade back in to end, since the clear can't fade.

const bandsAround = (h) => {
  if (!h) return [{ k: 'all', x: 0, y: 0, w: 1920, h: 1080 }]
  return [
    { k: 'all', x: 0, y: 0, w: 1920, h: h.y },
    { k: 'b', x: 0, y: h.y + h.h, w: 1920, h: 1080 - h.y - h.h },
    { k: 'l', x: 0, y: h.y, w: h.x, h: h.h },
    { k: 'r', x: h.x + h.w, y: h.y, w: 1920 - h.x - h.w, h: h.h },
  ]
}

const FADE_MS = 250

const cornersOf = (h) => {
  if (!h) return []
  const r = h.r || 18
  return [
    { k: 'tl', x: h.x, y: h.y, hx: 0, hy: 0 },
    { k: 'tr', x: h.x + h.w - r, y: h.y, hx: -r, hy: 0 },
    { k: 'bl', x: h.x, y: h.y + h.h - r, hx: 0, hy: -r },
    { k: 'br', x: h.x + h.w - r, y: h.y + h.h - r, hx: -r, hy: -r },
  ].map((c) => ({ ...c, r, shader: ['holePunch', { x: c.hx, y: c.hy, w: r * 2, h: r * 2, radius: r }] }))
}

export default function StackBackdrop(props) {
  const bands = createMemo(() => bandsAround(props.hole))
  const corners = createMemo(() => cornersOf(props.hole))
  const page = usePage()
  const covers = () => !props.hole && !props.clear && (page ? page.active() : true)
  const [fill, setFill] = createSignal(covers())
  let wait = null
  createEffect(() => {
    const on = covers()
    clearTimeout(wait)
    if (!on) setFill(false)
    else if (!fill()) wait = setTimeout(() => setFill(true), FADE_MS)
  })
  onCleanup(() => clearTimeout(wait))
  return (
    <view width={1920} height={1080} alpha={props.clear ? 0 : 1} transition={{ alpha: { duration: FADE_MS } }}>
      <For each={bands()}>
        {(b) => (
          <view x={b.x} y={b.y} width={b.w} height={b.h} clipping>
            <view x={-b.x} y={-b.y} width={1920} height={1080}>
              <BackdropLayer
                url={props.url}
                placement={homeBackdropStyle(props.s)}
                blur={props.s.backdropBlurHome}
                bg={props.look.background.slice(0, 7)}
                scrim={props.look.scrim}
                instant={b.k !== 'all'}
                flat={props.look.holeCorner}
                fill={fill() && b.k === 'all' && !props.hole}
              />
            </view>
          </view>
        )}
      </For>
      <view>
        <For each={corners()}>{(c) => <view x={c.x} y={c.y} width={c.r} height={c.r} color={props.look.holeCorner} shader={c.shader} />}</For>
      </view>
    </view>
  )
}
