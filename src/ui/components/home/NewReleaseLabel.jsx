import $L from '../../../services/i18n.js'
import { Show, createEffect, createMemo, createSignal, on } from 'solid-js'
import { NEW_EPISODES, NEW_MOVIE, NEW_SEASON, NEW_SERIES } from '../../../utils/mediaBarNewRelease.js'
import { cssShift, fontFor, uiFont } from '../../text.js'
import { theme } from '../../theme.js'

// A media bar's new release label: a rule in the bar's ink down the left of an uppercase kind and, under it,
// the season, the episode or a new movie's tagline. It tells its parent how tall it drew through
// onSize(h), 0 when there's nothing to show.
// shortcut: the tagline is upright, since the app ships no italic Roboto. Add Roboto-BoldItalic to
// the fonts if the slant matters.
// A show the viewer hasn't started counts its seasons instead of naming an episode, and one new
// episode of a started show reads singular.
const LABELS = {
  [NEW_SERIES]: () => $L('New Series'),
  [NEW_SEASON]: () => $L('New Season'),
  [NEW_EPISODES]: (p) => (!p.unstarted && p.count === 1 ? $L('New Episode') : $L('New Episodes')),
  [NEW_MOVIE]: () => $L('New Movie'),
}

const detailOf = (kind, p) => {
  if (kind === NEW_MOVIE) return ''
  if (kind !== NEW_EPISODES) return $L('Season {number}').replace('{number}', p.season)
  if (p.unstarted) return $L('{count} Seasons').replace('{count}', p.season)
  if (p.episode === '' || p.episode == null) return ''
  return p.first === '' || p.first == null ? `S${p.season}:E${p.episode}` : `S${p.season}:E${p.first}–${p.episode}`
}

// What the label says for a slide's release (releaseOf in barKit.js): the uppercase kind, the detail
// line and a new movie's tagline, or null when there's nothing to show.
export const releaseText = (p) => {
  if (!p.kind || !LABELS[p.kind]) return null
  return { label: LABELS[p.kind](p).toUpperCase(), detail: detailOf(p.kind, p), quote: p.kind === NEW_MOVIE ? p.tagline || '' : '' }
}

const LABEL_LH = 23 * 1.2
const SHIFT = { label: cssShift(23), line: cssShift(40) }
const LINE_LH = 40 * 1.15

export default function NewReleaseLabel(props) {
  const [quoteH, setQuoteH] = createSignal(0)
  const model = createMemo(() => {
    const t = releaseText(props)
    return t && { ...t, labelFont: uiFont('bold'), quoteFont: fontFor(t.quote, 'bold'), detailFont: uiFont('bold') }
  })
  const height = createMemo(() => {
    const m = model()
    if (!m) return 0
    return LABEL_LH + (m.detail ? LINE_LH : m.quote ? quoteH() || LINE_LH : 0)
  })
  createEffect(on(height, (h) => props.onSize && props.onSize(h)))
  // MakD draws over its own dark overlay and passes white.
  const ink = () => props.ink || theme().onSurface
  return (
    <view x={props.x} y={props.y}>
      <Show when={model()} keyed>
        {(m) => (
          <view>
            <view width={3} height={height()} color={ink()} />
            <text
              x={20}
              y={SHIFT.label}
              fontFamily={m.labelFont}
              fontSize={23}
              lineHeight={27.6}
              letterSpacing={2}
              maxWidth={650}
              maxLines={1}
              color={ink()}
            >
              {m.label}
            </text>
            <text
              x={20}
              y={27.6 + SHIFT.line}
              fontFamily={m.detailFont}
              fontSize={40}
              lineHeight={46}
              maxWidth={650}
              maxLines={1}
              color={ink()}
            >
              {m.detail}
            </text>
            <text
              x={20}
              y={27.6 + SHIFT.line}
              fontFamily={m.quoteFont}
              fontSize={40}
              lineHeight={46}
              maxWidth={650}
              maxLines={2}
              color={ink()}
              onEvent={{ loaded: (_, e) => e.dimensions.h && setQuoteH(e.dimensions.h) }}
            >
              {m.quote}
            </text>
          </view>
        )}
      </Show>
    </view>
  )
}
