import $L from '../../../services/i18n.js'
import { For, createMemo, createSelector, createSignal } from 'solid-js'
import { hidesMediaDescription } from '../../../pages/Details/detailsMedia.js'
import { kidsModeSettings } from '../../../utils/kidsMode.js'
import * as settings from '../../../state/settings.js'
import { thumbUrl } from '../../images.js'
import { fontFor, textWidth, uiFont } from '../../text.js'
import { theme, shadowColor } from '../../theme.js'
import { hex } from '../../color.js'
import { EB, episodeLine, episodeRows, keepInView } from './layouts.js'

const TITLE_LINE = EB.TITLE_SIZE * 1.17
const MARGIN = 300
const COVER = { resizeMode: { type: 'cover' } }
const BADGE_EDGE = { width: 1.5, color: hex('#ffffff') }
const BADGE_SHADOW = { color: shadowColor('#00000099'), x: 0, y: 1.5, blur: 4, spread: 0 }

const thumb = (it) => thumbUrl(it, 320)

// The line over an entry's title: the show and its episode, or Movie and the year, then the rating.
const entryLine = (it) => {
  const episode = it.Type === 'Episode'
  return [
    episode ? it.SeriesName : it.Type === 'Movie' ? $L('Movie') : '',
    episode ? episodeLine(it) : it.ProductionYear ? String(it.ProductionYear) : '',
    it.OfficialRating,
  ]
    .filter(Boolean)
    .join(' · ')
}

// The playing playlist's queue: a dialog like the episode browser's, without seasons, listing the entries in the order
// they play. The holder mounts it, calls open(entries, playingAt), focuses it, and hears onPick(entry, at) while
// canPick() allows it. A watch party or a SyncPlay group moves the queue for everyone, so there it's only looked at.
// Back is the holder's.
export default function QueueBrowser(props) {
  const [rows, setRows] = createSignal([])
  const [count, setCount] = createSignal('')
  const [cur, setCur] = createSignal(0)
  const [scroll, setScroll] = createSignal(0)
  const [active, setActive] = createSignal(false)
  const title = $L('Playback queue')
  const titleFont = fontFor(title, 'bold')
  const countX = 41.07 + textWidth(title, 33.39, 'bold') + 24
  const countFont = uiFont('medium')
  let entries = []

  const t = createMemo(() => theme())
  const shape = createMemo(() => {
    const th = t()
    if (th.isPixel) return { radius: 0, border: { width: 3, color: hex(th.surfaceVariant) } }
    return { radius: 33.39, border: { width: 1, color: hex(th.isGlass ? '#ffffff33' : th.os(0.12)) } }
  })
  // A short queue keeps the panel to its own height.
  const fullH = () => {
    const list = rows()
    const last = list[list.length - 1]
    return last ? last.y + last.h + EB.ROW_GAP : 0
  }
  const listH = () => Math.min(EB.CONTENT_H, fullH())
  const maxScroll = () => Math.max(0, fullH() - listH())
  const panelH = () => EB.PANEL_PAD * 2 + TITLE_LINE + EB.TITLE_PAD_B + EB.RULE + EB.CONTENT_TOP + listH() + EB.BORDER * 2
  const panelY = () => (1080 - panelH()) / 2
  const ruleY = EB.BORDER + EB.PANEL_PAD + TITLE_LINE + EB.TITLE_PAD_B
  const listY = ruleY + EB.RULE + EB.CONTENT_TOP

  // Rows near the scrolled window exist as nodes, the rest are left out.
  const shown = createMemo(() => {
    const top = scroll() - MARGIN
    const bottom = scroll() + listH() + MARGIN
    return rows().filter((r) => r.y + r.h > top && r.y < bottom)
  })
  const rowLit = createSelector(() => (active() ? cur() : -1))

  const open = (list, at) => {
    entries = list
    const st = kidsModeSettings(settings.all())
    const laid = episodeRows(
      list.map((it) => (hidesMediaDescription(it, st) ? { ...it, Overview: '' } : it)),
      null,
      { thumb },
    ).map((r, i) => {
      const line = entryLine(list[i])
      return { ...r, current: i === at, line, lineFont: fontFor(line, 'bold') }
    })
    setRows(laid)
    setCount(`${at + 1} / ${list.length}`)
    setCur(Math.max(0, at))
    const r = laid[at]
    setScroll(Math.min(maxScroll(), Math.max(0, (r ? r.y : 0) - 24)))
  }
  const focusRow = (i) => {
    const r = rows()[i]
    if (!r) return
    setCur(i)
    setScroll(keepInView(scroll(), r.y, r.h, listH(), maxScroll() + listH()))
  }
  // Rows follow the Magic Remote's cursor (app/pointer.js). A row in full view takes focus on hover. One
  // the list would scroll to only takes it on a click, so the list doesn't move under the cursor.
  const pointRow = (i) => {
    const r = rows()[i]
    if (!r || r.y < scroll() || r.y + r.h > scroll() + listH()) return
    if (cur() !== i) setCur(i)
  }

  return (
    <view
      ref={(n) => {
        n.open = open
        if (props.ref) props.ref(n)
      }}
      width={1920}
      pointerModal
      height={1080}
      onFocusChanged={setActive}
      onUp={() => {
        if (cur() > 0) focusRow(cur() - 1)
        return true
      }}
      onDown={() => {
        if (cur() < rows().length - 1) focusRow(cur() + 1)
        return true
      }}
      onLeft={() => true}
      onRight={() => true}
      onEnter={() => {
        const it = entries[cur()]
        if (it && props.canPick()) props.onPick(it, cur())
        return true
      }}
    >
      <view width={1920} height={1080} color="#0000008a" />
      <view x={325.56} y={panelY()} width={1268.87} height={panelH()}>
        <view
          width={1268.87}
          height={panelH()}
          borderRadius={shape().radius}
          color={t().surface.slice(0, 7) + 'e6'}
          border={shape().border}
        />
        <text fontFamily={titleFont} fontSize={33.39} x={41.07} y={34.39} maxLines={1} color={t().accentTitles ? t().accent : t().onSurface}>
          {title}
        </text>
        <text fontFamily={countFont} fontSize={33.39} x={countX} y={34.39} maxLines={1} color={t().os(0.6)}>
          {count() || ' '}
        </text>
        <view x={1} y={ruleY} width={1266.87} height={1.67} color={t().os(0.08)} />

        <view x={34.39} y={listY} width={1200.09} height={Math.max(1, listH())} clipping>
          <view y={-scroll()} width={1200.09} height={maxScroll() + listH()}>
            <For each={shown()}>
              {(r) => {
                const focused = () => rowLit(r.idx)
                return (
                  <view
                    y={r.y}
                    width={1200.09}
                    height={r.h}
                    onPointerOver={() => pointRow(r.idx)}
                    onPointerClick={() => {
                      focusRow(r.idx)
                      return true
                    }}
                  >
                    <view width={1200.09} height={r.h} borderRadius={16} color={focused() ? t().accentA(0.3) : r.current ? t().accentA(0.18) : t().os(0.06)} />
                    <view width={1200.09} height={r.h} borderRadius={16} color="#00000000" border={{ width: 3, color: hex(t().accentA(0.5)) }} alpha={!focused() && r.current ? 1 : 0} />
                    <view width={1200.09} height={r.h} borderRadius={16} color="#00000000" border={{ width: 3, color: hex(t().focus) }} alpha={focused() ? 1 : 0} />
                    <view x={17} y={17} width={320} height={180} borderRadius={12} color={t().os(0.08)}>
                      <view alpha={r.thumb ? 0 : 1} x={128} y={58} width={64} height={64} src="icons/episode_placeholder.webp" color={t().os(0.3)} />
                      <view alpha={r.thumb ? 1 : 0} width={320} height={180} borderRadius={12} src={r.thumb} textureOptions={COVER} />
                      <view alpha={r.pct > 0 ? 1 : 0} x={6} y={162} width={308} height={12} borderRadius={6} color="#0000008a">
                        <view height={12} borderRadius={6} color={t().accent} width={Math.max(1, 3.08 * r.pct)} />
                      </view>
                      <view alpha={r.played ? 1 : 0} x={286} y={8} width={26} height={26}>
                        <view width={26} height={26} borderRadius={13} color="#00000000" shadow={BADGE_SHADOW} />
                        <view width={26} height={26} borderRadius={13} color={t().accentA(0.9)} border={BADGE_EDGE} />
                        <view x={5.5} y={5.5} width={15} height={15} src="icons/watched_check.webp" color={t().onAccent} />
                      </view>
                    </view>
                    <text fontFamily={r.lineFont} fontSize={22} x={363} y={23} maxWidth={820.09} maxLines={1} color={t().os(0.6)}>
                      {r.line || ' '}
                    </text>
                    <text fontFamily={r.titleFont} fontSize={30} x={363} y={54.74} maxWidth={820.09} lineHeight={36} color={t().onSurface}>
                      {r.title || ' '}
                    </text>
                    <text
                      alpha={r.overview ? 1 : 0}
                      fontFamily={r.overviewFont}
                      fontSize={22}
                      x={363}
                      y={64.74 + r.titleH}
                      maxWidth={820.09}
                      maxLines={3}
                      lineHeight={29.7}
                      color={t().os(0.72)}
                    >
                      {r.overview || ' '}
                    </text>
                  </view>
                )
              }}
            </For>
          </view>
        </view>
      </view>
    </view>
  )
}
