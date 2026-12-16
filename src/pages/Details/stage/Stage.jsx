import { For, createSignal, untrack } from 'solid-js'
import { activeElement } from '@solidtv/solid'
import Draw from './Draw.jsx'
import { emptyList, finishList } from './Draw.js'
import StyledActions from './Actions.jsx'
import StageRail from './Rail.jsx'
import StageChips from './Chips.jsx'
import StageFacts from './Facts.jsx'
import Overview from '../../../ui/components/details/Overview.jsx'
import Episodes from '../minimalist/Episodes.jsx'
import ClassicRow from '../classic/Row.jsx'
import { reviewsRow } from '../classic/sections.js'
import SeerrStatusDownloads, { downloadsLayout } from '../../../ui/components/seerr/SeerrStatusDownloads.jsx'
import { themeSpacing } from '../../../ui/text.js'
import { navOnLeft, sideNavRoom, theme } from '../../../ui/theme.js'
import { focusNav } from '../../../app/focus.js'
import { focusScroll } from '../../../ui/components/nav/focusScroll.js'
import { usePage } from '../../../app/PageStack.jsx'
import { actionRow } from '../modern/actions.js'
import { ACTIONS, NAVBAR, STAGE_BUTTON_CAP, stageNeighbour, trackProps } from './stageRules.js'
import { addAt, infoBlock, overviewBlock, posterBlock, titleBlock } from './blocks.js'
import { collectionStops, rowStops, seerrSeasonsStop } from './stops.js'
import { seerrBlock } from './seerrBlock.js'
import {
  EPISODES_ID, FACTS_ID, NO_BOX, NO_CHIP, OVERVIEW_ID, PAD_END, PAD_TOP, PAGE_H, POSTER_W, REVIEWS_ID, SCROLL, SEERR_ID, SLOTS, SHOW_TYPES,
  SeerrChip, SeerrRing, TRACKS_ID, VIEW_H, createBackdrop, createStopFocus, railHandlers, railPool, seerrParts, spaced, stageLeft,
} from './page.jsx'
import { pageToolbar } from '../toolbar.js'
import { ROW_GAP } from '../rowSpacing.js'

// The Stage details style: the poster stands on the left with Play and the other buttons under it,
// and the title, its facts, ratings, tagline, overview, track pickers, the people and studios panel
// or the episodes sit beside it. Extras, the rows of other titles and the reviews run full width underneath.
// Details hands it everything through paint(bag) and focuses it with setFocus().
const BESIDE_GAP = 67

const NONE = { x: 0, y: 0, show: false }
const NO_OV = { ...NONE, text: '', font: 'roboto', box: null }
const NO_REVIEWS = { ...NONE, row: null }
const isSeerrRow = (cfg) => Boolean(cfg.panel) || /^stage-seerr/.test(cfg.id)

export default function Stage(props) {
  const page = usePage()
  const toolbar = pageToolbar(page)
  const p = props.page
  const { backdrop, scrim, paintBackdrop } = createBackdrop()
  const [scroll, setScrollTo] = createSignal(0)
  const [zone, setZone] = createSignal('actions')
  const [art, setArt] = createSignal(emptyList())
  const [hero, setHero] = createSignal(emptyList())
  const [seerrList, setSeerrList] = createSignal(emptyList())
  const [seerrPos, setSeerrPos] = createSignal(NONE)
  const [seerrChip, setSeerrChip] = createSignal(NO_CHIP)
  const [seerrFacts, setSeerrFacts] = createSignal(NO_BOX)
  // Which part of Seerr's block holds focus, the chip or the facts box, kept so focus comes back to
  // the last one.
  const [seerrPart, setSeerrPart] = createSignal('chip')
  const [act, setAct] = createSignal({ buttons: [], x: 0, y: 0, held: true })
  const [ov, setOv] = createSignal(NO_OV)
  const [overviewExpanded, setOverviewExpanded] = createSignal(false)
  const [chips, setChips] = createSignal(NONE)
  const [facts, setFacts] = createSignal(NONE)
  const [ep, setEp] = createSignal({ ...NONE, left: true })
  const [slots, setSlots] = createSignal([])
  const [reviewsAt, setReviewsAt] = createSignal(NO_REVIEWS)
  const [dl, setDl] = createSignal({ x: 0, y: 0, bars: downloadsLayout(null) })
  const [painted, setPainted] = createSignal(false)
  const tokens = () => props.tokens

  // What paint() worked out that only the key handlers read.
  const m = { id: null, v: null, pos: {}, rails: {}, stops: { beside: [], below: [] }, buttons: [], behind: [], contentH: VIEW_H }
  const refs = { rails: [] }
  const pool = railPool(SLOTS, () => m.v && layout())
  const slotAt = (i) => slots()[i] || NONE
  let root = null
  const { onRailSelect, onRailLong, onRailNearEnd } = railHandlers(p, () => m.rails)

  // The loading skeleton: the poster, Play and four circles, and beside them the title, the facts
  // line, a ratings chip and three lines of overview.
  const skeletonBoxes = () => {
    // Details asks for these as a load starts, and the skeleton shows in place of the page.
    setPainted(false)
    const L = stageLeft(sideNavRoom())
    const tok = props.tokens
    const box = tok && !tok.isGlass && tok.os ? tok.os(0.14) : '#ffffff29'
    const out = []
    const add = (k, x, y, w, h, r = 8) => out.push({ k, x, y, w, h, r, color: box })
    add('poster', L, PAD_TOP, 388, 582, 13)
    add('play', L, PAD_TOP + 582 + 28, 388, 86, 43)
    ;[0, 1, 2, 3].forEach((i) => add(`c${i}`, L + i * 100.66, PAD_TOP + 582 + 28 + 86 + 24, 86, 86, 43))
    const bx = L + POSTER_W + BESIDE_GAP
    const bw = 1920 - PAD_END - bx
    let y = PAD_TOP
    add('title', bx, y, 480, 110)
    y += 110 + 16
    ;[63, 36, 84, 72, 63].reduce((x, w, i) => {
      add(`m${i}`, x, y, w, 20, 4)
      return x + w + 13
    }, bx)
    y += 20 + 14
    add('rating', bx, y, 104, 48, 6)
    y += 48 + 18
    add('o0', bx, y, bw * 0.7, 20, 4)
    y += 30
    add('o1', bx, y, bw * 0.7, 20, 4)
    y += 30
    add('o2', bx, y, bw * 0.4, 20, 4)
    return out
  }

  const paint = (v) =>
    untrack(() => {
      const it = v.item
      if (m.id !== it.Id) {
        m.id = it.Id
        setZone('actions')
        setScrollTo(0)
        setOverviewExpanded(false)
        setSeerrPart('chip')
        if (refs.actions) refs.actions.selectFirst()
      }
      m.v = v
      setPainted(true)
      paintBackdrop(v)
      const row = actionRow(v.actionInput, { omitTrackButtons: true, buttonCap: STAGE_BUTTON_CAP, overflowAsMenu: true, longLabels: true })
      m.behind = row.behind
      m.buttons = row.buttons
      p.setBehind(row.behind)
      layout()
    })

  const layout = () =>
    untrack(() => {
      const v = m.v
      const it = v.item
      const s = v.settings
      const L = stageLeft(sideNavRoom(s))
      const bx = L + POSTER_W + BESIDE_GAP
      const bw = 1920 - PAD_END - bx
      const out = emptyList()
      const isShow = SHOW_TYPES.indexOf(it.Type) >= 0

      const poster = posterBlock(v, POSTER_W)
      const posterH = poster.size[1]
      // The poster draws in a list of its own under the rest, since a list draws its pictures over
      // its boxes and the poster's marks are boxes.
      setArt(finishList(addAt(emptyList(), poster.pic, L, PAD_TOP)))
      addAt(out, poster.marks, L, PAD_TOP)
      const actY = PAD_TOP + posterH + 28
      const actH = 86 + (m.buttons.length > 1 ? 24 + 86 : 0) + 34
      setAct({ buttons: m.buttons, x: L, y: actY, held: !v.settled })

      let y = PAD_TOP
      const title = titleBlock(v, v.logoAt(700), bw)
      addAt(out, title.list, bx, y)
      y += title.size[1] + 17
      const info = infoBlock(v, bw)
      addAt(out, info.list, bx, y)
      y += info.size[1]
      const overviewText = !v.hideDescription ? v.overviewText : ''
      if (overviewText) {
        y += 20
        const o = overviewBlock(overviewText, bw, overviewExpanded())
        setOv({ show: true, x: bx, y, text: o.text, font: o.font, box: o.box })
        y += o.h
      } else {
        setOv(NO_OV)
      }
      const bars = downloadsLayout(v.seerr && v.seerr.downloads)
      setDl({ x: bx, y: y + 16, bars })
      if (bars.h) y += 16 + bars.h

      const beside = []
      const below = []
      const pos = {}
      const chipsH = refs.chips ? refs.chips.draw({ props: trackProps(v), w: bw, shareRow: false }) : 0
      if (chipsH) {
        y += 30
        setChips({ x: bx, y, show: true })
        pos[TRACKS_ID] = { y, h: chipsH }
        beside.push(TRACKS_ID)
        y += chipsH
      } else setChips(NONE)
      const factsH = !isShow && refs.facts ? refs.facts.draw({ item: it.Type === 'BoxSet' ? { ...it, People: v.lists.cast } : it, showsSection: v.showsSection, w: bw, weighByText: false }) : 0
      if (factsH) {
        y += 30
        setFacts({ x: bx, y, show: true })
        pos[FACTS_ID] = { y, h: factsH }
        beside.push(FACTS_ID)
        y += factsH
      } else setFacts(NONE)
      const episodes = refs.episodes
      const epData = { item: it, settings: s, serverUrl: v.server, seasons: v.lists.seasons, episodes: v.lists.episodes, seriesEpisodes: v.lists.seriesEpisodes, nextUp: v.lists.nextUp[0] }
      let epAt = { ...NONE, left: true }
      if ((it.Type === 'Series' || it.Type === 'Season') && episodes) {
        const h = episodes.draw({ ...epData, w: bw })
        if (h) {
          // The episodes' own 34px top margin collapses with the stop's 30px.
          y += 34
          epAt = { x: bx, y, show: true, left: true }
          pos[EPISODES_ID] = { y, h }
          beside.push(EPISODES_ID)
          y += h
        }
      }
      // A show only in Seerr has its seasons beside the poster in place of the episodes.
      const seasons = seerrSeasonsStop(v)
      let seasonsAt = null
      pool.begin()
      const seasonsSlot = seasons ? pool.slot(seasons.id) : -1
      if (seasons && pool.has(refs.rails, seasonsSlot)) {
        y += 30
        seasonsAt = { x: bx, y, h: refs.rails[seasonsSlot].draw({ ...seasons, w: bw, bleedRight: PAD_END }) }
        pos[seasons.id] = { y, h: seasonsAt.h }
        beside.push(seasons.id)
        y += seasonsAt.h
      }
      let bottom = Math.max(actY + actH, y)

      const fullW = 1920 - PAD_END - L
      if (it.Type === 'Episode' && v.showsSection('moreEpisodes') && episodes) {
        const h = episodes.draw({ ...epData, w: fullW })
        if (h) {
          bottom += ROW_GAP
          epAt = { x: L, y: bottom, show: true, left: false }
          pos[EPISODES_ID] = { y: bottom, h }
          below.push(EPISODES_ID)
          bottom += h
        }
      }
      setEp(epAt)
      const rails = collectionStops(v).concat(rowStops(v))
      // The reviews follow the library's rows and come before Seerr's.
      if ((v.lists.reviews || []).length) {
        const at = rails.findIndex(isSeerrRow)
        rails.splice(at < 0 ? rails.length : at, 0, { id: REVIEWS_ID })
      }
      const railRefs = {}
      const placed = []
      let block = null
      let reviews = null
      if (seasonsAt) {
        placed[seasonsSlot] = { x: seasonsAt.x, y: seasonsAt.y, show: true }
        railRefs[seasons.id] = { slot: seasonsSlot, cfg: seasons }
      }
      rails.forEach((cfg) => {
        // Seerr's tags, facts and streaming draw together as one block, placed where the first of them comes.
        if (cfg.panel) {
          if (block) return
          block = seerrBlock(v.seerr)
          if (!block) return
          bottom += ROW_GAP
          setSeerrPos({ x: L, y: bottom, show: true })
          const parts = seerrParts(block)
          pos[SEERR_ID] = { y: bottom, h: block.h, chip: block.chip, facts: parts.boxes.facts || null }
          setSeerrList(parts.list)
          setSeerrChip(parts.chip)
          setSeerrFacts(parts.boxes.facts || NO_BOX)
          below.push(SEERR_ID)
          bottom += block.h
          return
        }
        if (cfg.id === REVIEWS_ID) {
          reviews = reviewsRow(v.lists.reviews)
          reviews.clipW = fullW + 40
          bottom += ROW_GAP
          setReviewsAt({ x: L, y: bottom, show: true, row: reviews })
          pos[REVIEWS_ID] = { y: bottom, h: reviews.h }
          below.push(REVIEWS_ID)
          bottom += reviews.h
          return
        }
        if (!cfg.entries.length) return
        const at = pool.slot(cfg.id)
        if (!pool.has(refs.rails, at)) return
        const h = refs.rails[at].draw({ ...cfg, w: fullW, bleedRight: PAD_END })
        bottom += ROW_GAP
        placed[at] = { x: L, y: bottom, show: true }
        railRefs[cfg.id] = { slot: at, cfg }
        pos[cfg.id] = { y: bottom, h }
        below.push(cfg.id)
        bottom += h
      })
      if (!reviews) setReviewsAt(NO_REVIEWS)
      if (!block) {
        setSeerrPos(NONE)
        setSeerrList(emptyList())
        setSeerrChip(NO_CHIP)
        setSeerrFacts(NO_BOX)
      }
      pool.clear(refs.rails)
      setSlots(placed)
      const held = refs.rails.indexOf(activeElement()) >= 0
      const was = m.stops.beside.concat(m.stops.below)
      const before = m.pos
      m.rails = railRefs
      m.pos = pos
      m.contentH = bottom + PAD_END
      anchorStop(before)
      // The overview leads the column. It only takes focus once its text runs long enough to open up.
      m.stops = { beside: (overviewText ? [OVERVIEW_ID] : []).concat(beside), below }
      setHero(spaced(finishList(out)))
      const z = zone()
      if (z !== 'actions' && z !== OVERVIEW_ID && !pos[z]) refocusGone(was, held)
    })

  const { focusZone, setScroll, anchorStop, focusStop, refocusGone, lost, onAction, onOverviewToggle, onBack, onPointerFocus } = createStopFocus({
    m, refs, p, root: () => root, zone: [zone, setZone], scroll: [scroll, setScrollTo], toolbar, ov, expanded: [overviewExpanded, setOverviewExpanded], layout,
    seerrPart: [seerrPart, setSeerrPart],
  })
  const go = (target, direction) => {
    let next = target
    const navbarTop = !navOnLeft()
    while (next) {
      if (next === NAVBAR) {
        setScroll(0)
        focusNav()
        return
      }
      if (next === ACTIONS) {
        if (refs.actions) refs.actions.selectFirst()
        focusZone('actions')
        setScroll(0)
        return
      }
      if (focusStop(next)) return
      next = stageNeighbour(m.stops, next, direction, navbarTop)
    }
  }
  const move = (from, direction) => go(stageNeighbour(m.stops, from === 'actions' ? ACTIONS : from, direction, !navOnLeft()), direction)
  const toActions = () => go(ACTIONS, 'left')
  const isBeside = (id) => m.stops.beside.indexOf(id) >= 0

  const onActionsEdge = (dir) => {
    if (dir === 'up') {
      if (!navOnLeft()) go(NAVBAR, 'up')
    } else if (dir === 'down') move(ACTIONS, 'down')
    else if (dir === 'right') {
      if (m.stops.beside.length) move(ACTIONS, 'right')
      else if (refs.actions && refs.actions.cur() === 0 && m.buttons.length > 1) refs.actions.go(1)
    } else if (dir === 'left' && navOnLeft()) focusNav()
  }
  const onChipsEdge = (dir) => {
    if (dir === 'left') return toActions()
    if (dir === 'up' || dir === 'down') move(TRACKS_ID, dir)
  }
  const onFactsEdge = (dir) => {
    if (dir === 'left') return toActions()
    if (dir === 'up' || dir === 'down') move(FACTS_ID, dir)
  }
  const onEpisodesEdge = (dir) => {
    if (dir === 'left') return toActions()
    move(EPISODES_ID, dir)
  }
  const onRailEdge = (id, dir) => {
    if (dir === 'up' || dir === 'down') {
      move(id, dir)
      return true
    }
    // Beside the poster, Left off the first card goes back to the buttons and Right off the last
    // stays put. Below it the rail wraps, or Left goes to a sidebar.
    if (isBeside(id)) {
      if (dir === 'left') toActions()
      return true
    }
    return false
  }

  const seerrOn = (part) => zone() === SEERR_ID && seerrPart() === part && activeElement() === root
  // Up and Down move between the chip and the facts box, scrolling just enough to show the one that
  // takes focus.
  const seerrStep = (part) => {
    const at = m.pos[SEERR_ID]
    const box = at && at[part === 'chip' ? 'chip' : 'facts']
    if (zone() !== SEERR_ID || seerrPart() === part || !box) return false
    setSeerrPart(part)
    const top = at.y + box.y
    setScroll(focusScroll(top, part === 'chip' ? 53 : box.h, scroll(), VIEW_H, Math.max(0, m.contentH - VIEW_H)))
    return true
  }

  const view = (
    <view
      ref={(n) => (root = n)}
      onPointerFocus={onPointerFocus}
      width={1920}
      height={1080}
      alpha={painted() ? 1 : 0}
      onFocusChanged={(has) => has && toolbar.follow(scroll())}
      onUp={() => {
        if (!lost() && !seerrStep('chip')) move(zone(), 'up')
        return true
      }}
      onDown={() => {
        if (!lost() && !seerrStep('facts')) move(zone(), 'down')
        return true
      }}
      onLeft={() => {
        if (lost()) return true
        if (zone() === OVERVIEW_ID) toActions()
        else if (zone() === SEERR_ID && navOnLeft()) focusNav()
        return true
      }}
      onRight={() => {
        lost()
        return true
      }}
      onEnter={() => {
        if (!lost() && seerrOn('chip')) p.onSeerrPiece('chips')
        return true
      }}
      onBack={onBack}
    >
      <view width={1920} height={1080} color={theme().page} />
      <view alpha={backdrop() ? 1 : 0} width={1920} height={1080} src={backdrop() || undefined} textureOptions={{ resizeMode: { type: 'cover' } }} />
      <view width={1920} height={1080} color={scrim()} />
      <view transition={SCROLL} y={-scroll()} alpha={props.held ? 0 : 1} width={1920} height={PAGE_H}>
        <Draw list={art()} w={1920} h={PAGE_H} />
        <Draw list={hero()} w={1920} h={PAGE_H} />
        <StyledActions
          ref={(n) => (refs.actions = n)}
          variant="stacked"
          x={act().x}
          y={act().y}
          buttons={act().buttons}
          held={act().held}
          tokens={tokens()}
          onAction={onAction}
          onActionLong={(id) => p.onActionLong(id)}
          onActionFocus={() => {}}
          onActionsEdge={onActionsEdge}
        />
        <Overview
          ref={(n) => (refs.overview = n)}
          variant="stage"
          x={ov().x}
          y={ov().y}
          alpha={ov().show ? 1 : 0}
          text={ov().text}
          font={ov().font}
          box={ov().box}
          expanded={overviewExpanded()}
          spacing={themeSpacing()}
          tokens={tokens()}
          onOverviewToggle={onOverviewToggle}
        />
        <SeerrStatusDownloads x={dl().x} y={dl().y} bars={dl().bars} />
        <StageChips
          ref={(n) => (refs.chips = n)}
          x={chips().x}
          y={chips().y}
          alpha={chips().show ? 1 : 0}
          tokens={tokens()}
          onChip={(id) => p.runAction(id)}
          onChipsEdge={onChipsEdge}
        />
        <StageFacts
          ref={(n) => (refs.facts = n)}
          x={facts().x}
          y={facts().y}
          alpha={facts().show ? 1 : 0}
          tokens={tokens()}
          onFactsEdge={onFactsEdge}
          onFactsPerson={(person) => p.onCellSelect({ kind: 'person', item: person })}
          onFactsStudio={(name) => p.onCellSelect({ kind: 'studio', studioName: name })}
        />
        <Episodes
          ref={(n) => (refs.episodes = n)}
          large
          bleedRight={PAD_END}
          leftEdge={ep().left}
          x={ep().x}
          y={ep().y}
          alpha={ep().show ? 1 : 0}
          tokens={tokens()}
          onEpisodesEdge={onEpisodesEdge}
          onSeasonShown={p.pickSeason}
          onSeasonOpen={p.openSeason}
          // An episode's own card plays it, and any other opens.
          onEpisodeSelect={(e) => p.onCellSelect({ kind: 'episode', item: e })}
          onEpisodeLong={(e) => p.onCellLong({ item: e, kind: 'card' })}
          onEpisodesFocus={() => {}}
          onEpisodesResize={() => layout()}
        />
        <ClassicRow
          ref={(n) => (refs.reviews = n)}
          x={reviewsAt().x}
          y={reviewsAt().y}
          row={reviewsAt().row}
          tokens={tokens()}
          onEdge={(dir) => dir === 'left' && navOnLeft() && focusNav()}
          onSelect={(_, c) => p.onCellSelect({ kind: 'review', review: c.review })}
        />
        <view x={seerrPos().x} y={seerrPos().y} alpha={seerrPos().show ? 1 : 0} width={1920} height={PAGE_H}>
          <Draw list={seerrList()} w={1920} h={PAGE_H} />
          <SeerrChip chip={seerrChip()} on={seerrOn('chip')} />
          <SeerrRing box={seerrFacts()} on={seerrOn('facts')} />
        </view>
        <For each={pool.ids()}>
          {(i) => (
            <StageRail
              ref={(n) => (refs.rails[i] = n)}
              x={slotAt(i).x}
              y={slotAt(i).y}
              tokens={tokens()}
              onRailEdge={onRailEdge}
              onRailSelect={onRailSelect}
              onRailLong={onRailLong}
              onRailFocus={() => {}}
              onRailNearEnd={onRailNearEnd}
            />
          )}
        </For>
      </view>
    </view>
  )

  props.ref({
    paint,
    skeletonBoxes,
    setFocus: () => {
      toolbar.follow(scroll())
      if (zone() === SEERR_ID) {
        if (root) root.setFocus()
      } else focusZone(zone())
    },
  })
  return view
}
