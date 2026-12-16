import { For, Index, batch, createMemo, createSelector, createSignal } from 'solid-js'
import TabBar from '../../../ui/components/details/TabBar.jsx'
import { textWidth, wrapLines } from '../../../ui/components/details/measure.js'
import { byKey } from '../../../ui/components/details/keyed.js'
import { cssShift, fontFor, themeSpacing, uiFont } from '../../../ui/text.js'
import { hex } from '../../../ui/color.js'
import { navOnLeft } from '../../../ui/theme.js'
import { focusNav } from '../../../app/focus.js'
import { holdPress } from '../../../utils/longPress.js'
import { effectiveSeason, groupEpisodesBySeason, seasonOptions, showsSeasonTabs } from '../nouveau/nouveauSeasons.js'
import { minimalistCardUrl } from './minimalistRules.js'
import { hidesMediaDescription } from '../detailsMedia.js'
import { formatDuration } from '../../../utils/helpers.js'
import EpisodeCard, { cardMetrics } from './EpisodeCard.jsx'
import { cardText, railScroll, revealScroll } from './rail.js'
import { pointerFocus } from '../../../app/pointer.js'
import { episodeNumberText } from '../../../utils/episodeLabel.js'
import { statusDot } from '../../../ui/components/seerr/look.js'

// Season tabs over a rail of episode cards, and nothing else. A tab picks the season and the rail
// follows. Stage and Premiere draw the same section at their size.
//
// Props: `large` (Stage's size: a strip of season pills and the bigger card), `cardW` (a large card's
// width, 350 by default, a small card is always 266), `bleedRight` (how far the rail runs on past
// `w` into the margin on its right), `leftEdge` (the host has something of its own to the left,
// which then takes Left off the first tab or card, otherwise Left goes to a sidebar or, on a card,
// wraps), `rightEdge` (the same for Right off the last tab or card), `minimalist` (Minimalist's own
// page, where a card shows its description, runtime and progress only with the Minimalist Episode
// Details setting on), `tokens`, `x`, `y`, `alpha`.
// Its node has draw({item, settings, serverUrl, seasons, episodes, seriesEpisodes, nextUp, seerrSeasons, w}), which lays
// the section out in `w` and returns its height (0 with no episodes to show), contentHeight(), the
// height draw() last returned, hasTabs(), enter() and setFocus() (where it last left off, else its
// top), enterTabs(at) and enterRail().
// Calls onEpisodesEdge(dir) ('up' off the top part, 'down' off the rail, 'left' and 'right' as above),
// onEpisodeSelect(ep) on OK, onEpisodeLong(ep) on a held OK when given, onEpisodesFocus({y, h}) as
// a part takes focus, in section pixels, onEpisodesResize(h) when a picked season changes it,
// onSeasonShown(number) on every draw with the season the rail shows, and onSeasonOpen(number) when
// OK lands on the season that's already showing.
const SMALL = { w: 266, gap: 20, barH: 63, barGap: 18 }
const LARGE = { gap: 34, barH: 73, barGap: 10 }
// The card title steps up a size from this width.
const WIDE_CARD = 400

// The large season strip: 8px of track around 57px pills, 21.7px labels. A strip wider than its room
// scrolls by the least that shows the whole picked pill.
const LARGE_PAD = 8
const largePillW = (label, on) => 25 + textWidth(label, 21.7, on ? 'bold' : 'medium') + 25

const NO_PICK = { x: 0, w: 0 }
const GONE = {
  k: '', idx: -2, x: 0, img: '', title: '', titleFont: 'roboto', titleShift: 0, num: null, numText: '', numFont: 'roboto', numW: 0,
  played: false, current: false, item: null, progress: 0, barX: 0, runtime: '', runtimeFont: 'roboto', runtimeY: 0, overview: '',
  overviewFont: 'roboto', overviewY: 0, smallShift: 0, dot: null,
}
const DEFAULT_TOKENS = { accent: '#0a84ffff', onAccent: '#ffffffff', focus: '#00a4dcff', os: (a) => `#ffffff${Math.round(a * 255).toString(16)}` }

export default function Episodes(props) {
  const [rw, setRw] = createSignal(1688)
  const [tabs, setTabs] = createSignal([])
  const [active, setActive] = createSignal('')
  const [cards, setCards] = createSignal([])
  const [scroll, setScroll] = createSignal(0)
  const [cur, setCur] = createSignal(0)
  const [focusedPart, setFocusedPart] = createSignal('')
  const [box, setBox] = createSignal({ h: 0, railY: 0, railH: 0, cardH: 0, trackW: 0, cw: SMALL.w, ih: 0, m: cardMetrics(false, false) })
  const [pills, setPills] = createSignal([])
  const [barW, setBarW] = createSignal(0)
  const [barInner, setBarInner] = createSignal(0)
  const [barScroll, setBarScroll] = createSignal(0)
  const [tabCur, setTabCur] = createSignal(0)

  const m = { item: null, d: null, picked: null, part: 'rail', lastPart: '', lastTab: 0, startKey: null, startId: null, openedIn: null, list: [], gap: SMALL.gap, railTop: 0, barH: 0 }
  let bar
  let focusSelf = () => {}
  let self

  const t = () => props.tokens || DEFAULT_TOKENS
  const viewW = () => rw() + (Number(props.bleedRight) || 0)
  const square = () => Boolean(t().isPixel)
  const barFocused = () => focusedPart() === 'tabs'
  // The picked pill, which swells to the bar's height while the bar has focus.
  const picked = () => pills().find((p) => p.on) || NO_PICK
  const isFocus = createSelector(() => (focusedPart() === 'rail' ? cur() : -1))
  // Only the cards within a screen of the rail's view are built.
  const shown = createMemo(() => {
    const s = scroll()
    const v = viewW()
    const cw = box().cw
    return cards().filter((c) => c.x + cw >= s - v && c.x <= s + v * 2)
  })
  const at = byKey(shown, GONE)

  const draw = (d) =>
    batch(() => {
      const it = d.item
      if (!m.item || m.item.Id !== it.Id) {
        m.picked = null
        m.lastPart = ''
        m.lastTab = 0
        m.startKey = null
        m.startId = null
        m.openedIn = null
        setCur(0)
        setScroll(0)
        setBarScroll(0)
      }
      m.item = it
      m.d = d
      const w = d.w || 1688
      setRw(w)
      const all = it.Type === 'Season' ? d.episodes || [] : d.seriesEpisodes || []
      const groups = groupEpisodesBySeason(all)
      const numbers = Array.from(groups.keys())
      // The rail opens on the page's own episode, or on a series the one up next, in its season.
      const startEp = it.Type === 'Episode' ? it : it.Type === 'Series' ? d.nextUp : null
      const arrivedIn = m.openedIn != null ? m.openedIn : startEp ? startEp.ParentIndexNumber : undefined
      const season = effectiveSeason(numbers, m.picked, arrivedIn)
      if (props.onSeasonShown) props.onSeasonShown(season)
      // A show only Seerr knows has its seasons in the episodes' place, each opening its request.
      const list = d.seerrSeasons && d.seerrSeasons.length ? d.seerrSeasons : groups.get(season) || []
      m.list = list
      const showsTabs = showsSeasonTabs(it, groups)
      const large = Boolean(props.large)
      const cw = large ? Math.round(props.cardW || 350) : SMALL.w
      const gap = large ? LARGE.gap : SMALL.gap
      const mt = cardMetrics(large, large && (props.cardW || 350) >= WIDE_CARD)
      const ih = (cw * 9) / 16
      m.gap = gap
      const tb = showsTabs ? seasonOptions(groups, d.seasons || []).map((o) => ({ id: o.id, label: o.label })) : []
      const on = String(season)
      setTabs(tb)
      setActive(on)
      if (large && showsTabs) {
        let x = LARGE_PAD
        const ps = tb.map((tab) => {
          const pw = largePillW(tab.label, tab.id === on)
          const p = { id: tab.id, label: tab.label, x, w: pw, on: tab.id === on }
          x += pw
          return p
        })
        const inner = x + LARGE_PAD
        const bw = Math.min(inner, w)
        const chosen = ps.find((q) => q.on) || NO_PICK
        let s = barScroll()
        if (chosen.x - LARGE_PAD < s) s = chosen.x - LARGE_PAD
        else if (chosen.x + chosen.w + LARGE_PAD > s + bw) s = chosen.x + chosen.w + LARGE_PAD - bw
        setPills(ps)
        setBarW(bw)
        setBarInner(inner)
        setBarScroll(Math.max(0, Math.min(s, inner - bw)))
      } else setPills([])
      if (!list.length) {
        setCards([])
        setBox({ h: 0, railY: 0, railH: 0, cardH: 0, trackW: 0, cw, ih, m: mt })
        return 0
      }
      // Under the still each card stacks its title, runtime and overview, and the tallest sets the rail's height.
      const details = !props.minimalist || (d.settings && d.settings.minimalistEpisodeDetails === true)
      const lines = (s, size, weight, max) => wrapLines(s, size, weight, cw, max).length
      const text = list.map((ep) =>
        cardText(
          ep.Name || '',
          details && ep.RunTimeTicks ? formatDuration(ep.RunTimeTicks) : '',
          details && ep.Overview && !hidesMediaDescription(ep, d.settings) ? ep.Overview.replace(/\s+/g, ' ').trim() : '',
          ih,
          mt,
          lines,
        ),
      )
      const cardH = Math.max(...text.map((x) => x.h))
      const barH = large ? LARGE.barH : SMALL.barH
      const barGap = large ? LARGE.barGap : SMALL.barGap
      const railTop = showsTabs ? barH + barGap : 0
      // A focused card's ring stays inside it, so the rail is only as tall as its cards.
      const railH = cardH
      m.railTop = railTop
      m.barH = barH
      const current = it.Type === 'Episode' ? it.Id : null
      // minimalistCardUrl asks for twice the width it's given, which the 1080p canvas never draws.
      const url = { settings: d.settings, cardWidth: cw / 2 }
      setCards(
        list.map((ep, i) => {
          const num = ep.IndexNumber != null ? episodeNumberText(ep) : null
          const numW = num ? textWidth(num, mt.num, 'bold') : 0
          const pct = (ep.UserData && ep.UserData.PlayedPercentage) || 0
          const tx = text[i]
          return {
            k: ep.Id,
            idx: i,
            x: i * (cw + gap),
            img: ep._externalPosterUrl || minimalistCardUrl(d.serverUrl, ep, url) || '',
            title: ep.Name || '',
            titleFont: fontFor(ep.Name || '', 'bold'),
            titleShift: cssShift(mt.title),
            num,
            numText: num || '',
            numFont: fontFor(num || '', 'bold'),
            numW,
            played: Boolean(ep.UserData && ep.UserData.Played),
            dot: statusDot(ep._seerrStatus, mt.badge),
            current: ep.Id === current,
            item: ep,
            // The bar runs beside the number, clear of it by the inset.
            progress: details && pct > 0 && pct < 100 ? pct / 100 : 0,
            barX: num ? mt.inset + numW + mt.numPad * 2 + mt.inset : mt.inset,
            runtime: tx.runtime,
            runtimeFont: fontFor(tx.runtime, 'regular'),
            runtimeY: tx.runtimeY,
            overview: tx.overview,
            overviewFont: fontFor(tx.overview, 'regular'),
            overviewY: tx.overviewY,
            smallShift: cssShift(mt.small),
          }
        }),
      )
      const h = railTop + railH
      setBox({ h, railY: railTop, railH, cardH, trackW: list.length * (cw + gap) - gap, cw, ih, m: mt })
      // The start card, where the rail opens and is entered, is picked once, so a next up that moves
      // on, or lands after the viewer picked a season or entered the rail, leaves the rail be.
      if (m.openedIn == null && m.picked == null && startEp && list.some((ep) => ep.Id === startEp.Id)) {
        m.startId = startEp.Id
        m.openedIn = season
      }
      const start = Math.max(0, list.findIndex((ep) => ep.Id === m.startId))
      const startKey = list[start] && list[start].Id
      if (startKey !== m.startKey) {
        m.startKey = startKey
        setCur(start)
        setScroll(railScroll(start, cw, gap, list.length, w))
      } else {
        setCur(Math.min(cur(), list.length - 1))
        setScroll(Math.min(scroll(), Math.max(0, list.length * (cw + gap) - gap - w)))
      }
      return h
    })

  const hasTabs = () => tabs().length > 0
  const notify = () => {
    if (!props.onEpisodesFocus) return
    if (m.part === 'tabs') props.onEpisodesFocus({ y: 0, h: m.barH })
    else props.onEpisodesFocus({ y: m.railTop, h: box().railH })
  }
  const reveal = () => {
    const next = revealScroll(scroll(), cur(), box().cw, m.gap, m.list.length, rw(), viewW())
    if (next !== scroll()) setScroll(next)
  }
  const enterRail = () => {
    if (m.openedIn == null) m.openedIn = Number(active())
    m.part = 'rail'
    m.lastPart = 'rail'
    setFocusedPart('rail')
    focusSelf()
    reveal()
    notify()
  }
  // Either bar is entered on the picked season, and `at` puts the small one back on the tab it was on.
  const enterTabs = (at) => {
    m.part = 'tabs'
    m.lastPart = 'tabs'
    setFocusedPart('tabs')
    if (props.large) {
      setTabCur(Math.max(0, tabs().findIndex((tab) => tab.id === active())))
      focusSelf()
      notify()
      return
    }
    if (!bar) return
    bar.setFocus()
    const tab = at != null && tabs()[at]
    m.lastTab = tab ? at : Math.max(0, tabs().findIndex((x) => x.id === active()))
    // The bar's own focus handler lands on the open tab first, once the focus change applies.
    if (tab) Promise.resolve().then(() => bar.select(tab.id))
    notify()
  }
  // A single tab is no choice, so focus goes to the rail first and Up from it reaches the tab.
  const enter = () => {
    if (m.lastPart === 'rail' || !hasTabs() || (tabs().length < 2 && m.lastPart !== 'tabs')) return enterRail()
    enterTabs(m.lastPart === 'tabs' ? m.lastTab : null)
  }
  const edge = (dir) => props.onEpisodesEdge && props.onEpisodesEdge(dir)
  const move = (d) => {
    const n = m.list.length
    const next = cur() + d
    if (next >= 0 && next < n) {
      setCur(next)
      reveal()
      return
    }
    if (d < 0 && props.leftEdge) return edge('left')
    if (d > 0 && props.rightEdge) return edge('right')
    if (d < 0 && navOnLeft()) return focusNav()
    // With nothing out to the side the rail wraps rather than letting focus fall off its end.
    setCur(d < 0 ? n - 1 : 0)
    reveal()
  }
  const pick = (id) => {
    m.picked = Number(id)
    const h = m.d ? draw(m.d) : 0
    if (props.onEpisodesResize) props.onEpisodesResize(h)
  }
  const enterTab = (id) => {
    if (id !== active()) return pick(id)
    if (props.onSeasonOpen) props.onSeasonOpen(Number(id))
  }

  // A held OK opens the card's menu, so a card acts on release.
  const hold = holdPress()

  return (
    <view
      ref={(n) => {
        self = n
        const own = n.setFocus
        focusSelf = () => own.call(n)
        n.draw = draw
        n.contentHeight = () => box().h
        n.hasTabs = hasTabs
        n.enter = enter
        n.enterTabs = enterTabs
        n.enterRail = enterRail
        n.setFocus = enter
        if (props.ref) props.ref(n)
      }}
      x={props.x || 0}
      y={props.y || 0}
      alpha={props.alpha == null ? 1 : props.alpha}
      width={viewW()}
      height={box().h}
      onFocusChanged={(has) => {
        if (has) return
        setFocusedPart('')
        hold.cancel()
      }}
      onUp={() => {
        // Up from the rail enters the bar on the picked season.
        if (m.part === 'rail' && hasTabs()) enterTabs()
        else {
          if (tabs().length < 2) m.lastPart = ''
          edge('up')
        }
        return true
      }}
      onDown={() => {
        if (m.part === 'tabs') enterRail()
        else edge('down')
        return true
      }}
      onLeft={() => {
        if (m.part === 'rail') move(-1)
        else if (props.large && tabCur() > 0) {
          setTabCur(tabCur() - 1)
          pick(tabs()[tabCur()].id)
        } else if (props.leftEdge) edge('left')
        else if (navOnLeft()) focusNav()
        return true
      }}
      onRight={() => {
        if (m.part === 'rail') move(1)
        else if (props.large && tabCur() < tabs().length - 1) {
          setTabCur(tabCur() + 1)
          pick(tabs()[tabCur()].id)
        } else if (props.rightEdge) edge('right')
        return true
      }}
      onEnter={() => {
        if (m.part !== 'rail') {
          const tab = props.large && tabs()[tabCur()]
          if (tab) enterTab(tab.id)
          return true
        }
        const ep = m.list[cur()]
        if (!ep) return true
        if (!props.onEpisodeLong) {
          if (props.onEpisodeSelect) props.onEpisodeSelect(ep)
          return true
        }
        hold.start(ep, () => {
          props.onEpisodeLong(ep)
        })
        return true
      }}
      onMenu={() => {
        const ep = m.part === 'rail' && m.list[cur()]
        if (!ep || !props.onEpisodeLong) return false
        props.onEpisodeLong(ep)
        return true
      }}
      onEnterRelease={() => {
        return hold.end((ep) => {
          if (props.onEpisodeSelect) props.onEpisodeSelect(ep)
        })
      }}
    >
      <TabBar
        ref={(n) => (bar = n)}
        tabs={props.large ? [] : tabs()}
        active={active()}
        maxW={rw()}
        tokens={props.tokens}
        onTabFocus={(id) => (m.lastTab = Math.max(0, tabs().findIndex((tab) => tab.id === id)))}
        onTabEnter={enterTab}
      />
      <view alpha={props.large && tabs().length ? 1 : 0} width={barW()} height={73}>
        <view width={barW()} height={73} borderRadius={square() ? 0 : 36.5} color={t().os(0.08)} />
        <view width={barW()} height={73} clipping>
          <view x={-barScroll()} width={barInner()} height={73}>
            <view
              x={picked().x}
              y={8}
              width={picked().w}
              height={57}
              borderRadius={square() ? 0 : 28.5}
              color={t().accent}
              alpha={barFocused() ? 0 : 1}
            />
            <view x={picked().x} width={picked().w} height={73} borderRadius={square() ? 0 : 36.5} color={t().accent} alpha={barFocused() ? 1 : 0} />
            <view
              width={barInner()}
              height={73}
              // The Magic Remote's cursor focuses a season tab, and OK then opens it (app/pointer.js).
              onPointerChildOver={(i) => {
                pointerFocus(self)
                if (focusedPart() !== 'tabs') enterTabs(i)
                if (tabCur() !== i) setTabCur(i)
              }}
            >
              <Index each={pills()}>
                {(p) => (
                  <text
                    x={p().x + 25}
                    y={23.31}
                    fontFamily={uiFont(p().on ? 'bold' : 'medium')}
                    fontSize={21.7}
                    lineHeight={30.38}
                    letterSpacing={themeSpacing()}
                    color={p().on ? t().onAccent : t().os(0.75)}
                  >
                    {p().label}
                  </text>
                )}
              </Index>
            </view>
          </view>
        </view>
        <view
          width={barW()}
          height={73}
          borderRadius={36.5}
          color="#00000001"
          border={{ width: 4, color: hex(t().focus) }}
          alpha={barFocused() ? 1 : 0}
          pointerSkip
        />
      </view>
      <view y={box().railY} width={viewW()} height={box().railH} clipping>
        <view
          x={-scroll()}
          width={Math.max(1, box().trackW)}
          height={Math.max(1, box().cardH)}
          // The rail slides to its focused episode, so the Magic Remote's cursor rings one and a click
          // focuses it and opens it (app/pointer.js).
          pointerChildRing
          onPointerChildClick={(i) => {
            const c = at.at(at.keys()[i])
            if (!c) return false
            pointerFocus(self)
            enterRail()
            setCur(c.idx)
            reveal()
            notify()
            return true
          }}
        >
          <For each={at.keys()}>
            {(k) => {
              const c = () => at.at(k)
              return (
                <EpisodeCard
                  x={c().x}
                  card={c()}
                  w={box().cw}
                  ih={box().ih}
                  m={box().m}
                  focused={isFocus(c().idx)}
                  tokens={props.tokens}
                />
              )
            }}
          </For>
        </view>
      </view>
    </view>
  )
}
