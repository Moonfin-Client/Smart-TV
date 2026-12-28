import { getRenderer } from '@solidtv/solid'
import { For, Show, createMemo } from 'solid-js'
import { bled, edgeSlices, scaleBleed, useBleed } from './bleed.js'

// The full-screen layers under a page that Settings also draws as a preview. There they run on past
// the page to the display's edges (bleed.js), and on the page itself they're the size of the screen.
export const usePageBleed = () => {
  const bleed = useBleed()
  return createMemo(() => scaleBleed(bleed(), 2))
}

// Takes a box { x, y, w, h } of the page and runs the sides on the page's edges out to the display's.
export const useRunOut = () => {
  const bleed = usePageBleed()
  return (box) => bled(bleed(), box, 1920)
}

// The ground, a backdrop or a flat shade. [x], [width] and [height] are for one that covers part of the screen.
export default function Scenery(props) {
  const runOut = useRunOut()
  const at = createMemo(() => runOut({ x: props.x, w: props.width || 1920, h: props.height || 1080 }))
  return (
    <view
      x={at().x}
      y={at().y}
      width={at().w}
      height={at().h}
      alpha={props.alpha == null ? 1 : props.alpha}
      color={props.color || '#ffffffff'}
      src={props.src || undefined}
      textureOptions={props.textureOptions}
      shader={props.shader}
    />
  )
}

// The page color under a scene on the 960 by 540 design screen.
export function Ground(props) {
  const bleed = useBleed()
  const at = createMemo(() => bled(bleed(), { w: 960, h: 540 }))
  return <view x={at().x} y={at().y} width={at().w} height={at().h} color={props.color} />
}

const pieceOf = (texture, s) => getRenderer().stage.txManager.createTexture('SubTexture', { texture, x: s.sx, y: s.sy, w: s.sw, h: s.sh })

// A scrim baked by utils/scrimImage.js, or the [texture] of one the same size. It keeps its place over
// the page, and its outermost pixels carry on to the display's edges.
export function Scrim(props) {
  const bleed = usePageBleed()
  const slices = createMemo(() => edgeSlices(bleed()))
  return (
    <Show
      when={props.texture}
      fallback={
        <view alpha={props.src ? 1 : 0}>
          <view width={1920} height={1080} src={props.src || undefined} />
          <For each={slices()}>{(s) => <view x={s.x} y={s.y} width={s.w} height={s.h} src={props.src || undefined} srcX={s.sx} srcY={s.sy} srcWidth={s.sw} srcHeight={s.sh} />}</For>
        </view>
      }
    >
      <view>
        <view width={1920} height={1080} texture={props.texture} />
        <For each={slices()}>{(s) => <view x={s.x} y={s.y} width={s.w} height={s.h} texture={pieceOf(props.texture, s)} />}</For>
      </view>
    </Show>
  )
}
