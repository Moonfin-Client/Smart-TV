import { For, Show, createMemo, lazy } from 'solid-js'
import { accentWash } from './mediaBarKit.js'
import { SAMPLE_RATINGS } from './sampleRatings.js'
import { detailFallback } from './detailFallback.js'
import { detailPrefs, detailSample, sampleRecord } from './detailRules.js'
import { artColor, COVER } from './kit.js'
import { LitContext } from './bleed.js'
import { Ground } from './Scenery.jsx'

// The details preview: the real page in its preview mode, drawn with the settings being tried on one of
// the library's titles in [variant] ('layout' is the theme's own), or the style's drawn stand-in until
// the titles arrive. Quick Look draws its drawer over a row of them. The page's code loads the first
// time it shows.
const Details = lazy(() => import('../../../pages/Details/Details.jsx'))

export default function DetailPreview(props) {
  const variant = () => props.variant || 'v9'
  const id = createMemo(() => (detailSample(props.items || [], props.focusKey) || {}).id || '')
  const prefs = createMemo(() => detailPrefs(props.s, variant(), props.focusKey))
  // The page reads its title's record once, so a setting that changes the record opens it again.
  const pageKey = createMemo(() => (id() ? [id(), variant() === 'v8' ? 'drawer' : 'page', props.focusKey === 'detailOriginalTitleMode' ? props.focusKey : ''].join('|') : ''))
  const standIn = createMemo(() => {
    if (id()) return { boxes: [], grads: [] }
    const o = detailFallback(variant(), props.t)
    return { boxes: o.boxes, grads: o.grads.map((g) => ({ ...g, src: accentWash(g.w, g.h, props.t) })) }
  })
  const row = createMemo(() => {
    const shown = id() && variant() === 'v8' ? props.items.slice(0, 5) : []
    const w = (900 - 10 * (shown.length - 1)) / shown.length
    return shown.map((item, i) => ({ x: 30 + i * (w + 10), w, src: item.posterUrl || item.backdropUrl || '' }))
  })
  return (
    <view width={960} height={540}>
      <Ground color={props.t.background} />
      <view>
        <For each={standIn().grads}>{(g) => <view x={g.x} y={g.y} width={g.w} height={g.h} src={g.src} color="#ffffffff" />}</For>
      </view>
      <view>
        <For each={standIn().boxes}>{(b) => <view x={b.x} y={b.y} width={b.w} height={b.h} color={b.color} borderRadius={b.r} />}</For>
      </view>
      <view>
        <For each={row()}>{(p) => <view x={p.x} y={30} width={p.w} height={270} src={p.src} color={artColor(p.src, props.t)} borderRadius={7} textureOptions={COVER} />}</For>
      </view>
      <view scale={0.5} pivot={0} width={1920} height={1080}>
        <LitContext.Provider value={true}>
          <Show when={pageKey()} keyed>
            {(key) => {
              const [title, holder, focusKey] = key.split('|')
              return <Details preview prefs={prefs()} id={title} quickLook={holder === 'drawer'} sample={(record) => sampleRecord(record, focusKey)} sampleRatings={SAMPLE_RATINGS} />
            }}
          </Show>
        </LitContext.Provider>
      </view>
    </view>
  )
}
