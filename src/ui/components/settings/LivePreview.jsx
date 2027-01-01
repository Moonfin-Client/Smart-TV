import $L from '../../../services/i18n.js'
import { For, Show, createEffect, createMemo, createSignal, on, onCleanup } from 'solid-js'
import { cssShift, fontFor, uiFont } from '../../text.js'
import { hex } from '../../color.js'
import { theme } from '../../theme.js'
import { highMs } from '../../tier.js'
import { fx } from './fx.js'
import { dp } from './look.js'
import { textWidth } from '../details/measure.js'
import PreviewStage from './PreviewStage.jsx'
import { getStore } from '../../../state/store.js'
import { onHomeRowsShown } from '../../../state/homeRows.js'
import { settingsPick, triedOverrides } from '../previews/scenePick.js'
import { sceneOfRow } from '../../../pages/Settings/previewRows.js'
import { rowOptionsHome } from '../previews/rowOptionsHome.js'
import { lineCount } from '../previews/kit.js'
import { chipRowLayout } from '../previews/chipRow.js'
import { keyed, sameFields } from '../library/pageKit.js'
import { focusScroll } from '../nav/focusScroll.js'

// The live preview behind Settings: the stage fills the display with the screen the focused setting
// changes, laid out in the part the panel, whose right edge is at [left], leaves free between the
// scene bar at the top right and the card along the bottom, which spells that setting out with every
// choice a picker offers. With focus the bar takes Left and Right, focusing a scene shows it
// (onPickScene), and Left off the first or Back hands focus back (onLeaveChips). Its last button hides
// Settings (onToggleHidden), and while they're [hidden] the stage shows the screen at its full size.
const SCENE_LABELS = {
  home: () => $L('Home'),
  details: () => $L('Details Page'),
  player: () => $L('Player'),
  search: () => $L('Search'),
  calendar: () => $L('Calendar'),
  library: () => $L('Library'),
}

const EDGE = 48
const GAP = 24
const RIGHT = 1920 - EDGE
const TOGGLE = 'toggle'
const CARD_PAD_Y = dp(14)
const CARD_PAD_X = dp(18)
const CARD_MIN = dp(80)
const CHIP_FS = dp(12.5)
const CHIP_PAD = dp(12)
const CHIP_SHRINK = 0.75
const CHIP_GAP = dp(6)
const OPTION_PAD = dp(11)
const BLOCKED = '#ffc107ff'
const NOTE_FS = dp(12.5)
const LABEL_FS = dp(11)
const CHIP_H = 48.36
const CHIP_R = CHIP_H / 2
const CHIP_CLIP = dp(8)
const BAR_H = CHIP_H + 2 * CHIP_CLIP
const RADIUS = 33.39
const DOT_W = 25.05
const NONE = '#00000000'
const FADE_MS = 160
const edge = () => ({ width: 1, color: hex(theme().os(0.14)) })

// The first library of one of [types] in the order the server lists them, which is the user's own.
const firstLibrary = (libraries, types) => (libraries || []).find((lib) => types.indexOf(String(lib.CollectionType || '').toLowerCase()) >= 0) || null

export default function LivePreview(props) {
  const store = getStore()
  const [roTick, setRoTick] = createSignal(0)
  const [cur, setCur] = createSignal(0)
  const [active, setActive] = createSignal(false)
  const bold = () => uiFont('bold')
  const x0 = () => props.left + GAP
  const maxW = () => RIGHT - x0()
  // The scene bar: its label, the scenes and Hide settings, ending at the display's right margin. The
  // label goes first when they don't fit, then the chips' text shrinks, and then the chips scroll to
  // show the focused one.
  const bar = createMemo(() => {
    const names = (props.scenes || []).map((id) => [id, SCENE_LABELS[id] ? SCENE_LABELS[id]() : id])
    names.push([TOGGLE, props.hidden ? $L('Show settings') : $L('Hide settings')])
    const label = $L('Live preview').toUpperCase()
    const labelW = textWidth(label, LABEL_FS, 'bold', 2) + CHIP_CLIP
    const room = maxW() - 2 * CHIP_CLIP
    const textW = names.reduce((sum, n) => sum + textWidth(n[1], CHIP_FS, 'bold'), 0)
    const padW = names.length * (2 * CHIP_PAD + 2 + CHIP_GAP)
    const fs = CHIP_FS * Math.min(1, Math.max(CHIP_SHRINK, (room - padW) / textW))
    const list = names.map(([id, text]) => ({ id, label: text, w: textWidth(text, fs, 'bold') + 2 * CHIP_PAD + 2 }))
    const chipsW = list.reduce((sum, c) => sum + CHIP_GAP + c.w, 0)
    const named = chipsW + CHIP_CLIP + labelW <= room
    // Every chip carries its gap on its left, which the first has no use for without a label.
    const chipsX = named ? 2 * CHIP_CLIP + labelW : CHIP_CLIP - CHIP_GAP
    const row = chipRowLayout(list, room + CHIP_CLIP - chipsX, CHIP_GAP)
    return { ...row, fs, label: named ? label : '', chipsX, w: chipsX + row.boxW + CHIP_CLIP }
  })
  const [chipScroll, setChipScroll] = createSignal(0)
  const chips = createMemo(() => bar().items.map((c) => ({ ...c, x: c.off - chipScroll() })))
  const chipList = keyed(chips, (c) => c.id)
  // Scrolls the focused chip into view, inside the 8dp of padding the box clips at.
  const showChip = (i) => {
    const row = bar()
    const c = row.items[i]
    if (c) setChipScroll(focusScroll(CHIP_CLIP + c.off, c.w, chipScroll(), row.boxW + 2 * CHIP_CLIP, row.max))
  }
  createEffect(on(bar, () => showChip(cur()), { defer: true }))
  // The card: the path or a category's description, the name and what the preview does with it on
  // the left, and the choices wrapped in the right half.
  const card = createMemo(() => {
    const row = props.row
    if (!row) return null
    const innerW = maxW() - 2 * CARD_PAD_X
    const out = { lines: [], options: [], optionsX: 0, h: 0 }
    const list = row.options && row.options.length <= 8 ? row.options : []
    let x = 0
    let y = 0
    let w = 0
    list.forEach((option, index) => {
      const isLive = index === props.live
      const isSaved = props.tryingHere && index === row.saved && !isLive
      const label = String(option.label)
      const labelW = textWidth(label, CHIP_FS, 'bold')
      const tagW = isSaved ? dp(6) + textWidth($L('Saved').toUpperCase(), dp(10), 'bold') : 0
      const chipW = labelW + 2 * OPTION_PAD + 2 + tagW
      if (x > 0 && x + chipW > innerW * 0.55) {
        x = 0
        y += dp(6) + CHIP_H
      }
      out.options.push({ k: 'o' + index, label, x, y, w: chipW, live: isLive, saved: isSaved, tagX: OPTION_PAD + 1 + labelW + dp(6) })
      x += chipW + dp(6)
      w = Math.max(w, x - dp(6))
    })
    const optionsH = list.length ? y + CHIP_H : 0
    const textW = innerW - (list.length ? w + dp(20) : 0)
    let ty = 0
    const line = (k, text, size, lh, lines, color, dot) => {
      const w = dot ? textW - DOT_W : textW
      const weight = k === 'title' || k === 'status' ? 'bold' : 'regular'
      out.lines.push({ k, text, size, lh, lines, color, weight, dot: dot || '', y: ty, x: dot ? DOT_W : 0, w })
      ty += Math.min(lines, lineCount(text, size, weight, w)) * lh
    }
    if (row.path) line('path', row.path, dp(12), dp(18), 1, theme().os(0.6))
    line('title', row.title || '', dp(19), dp(25), 1, theme().onSurface)
    if (row.description) line('desc', row.description, dp(13.5), dp(19), 2, theme().os(0.6))
    if (row.key) {
      const shows = row.scene && !row.skipped
      const text = row.blocked || (shows ? $L('Shows on the {screen} preview').replace('{screen}', SCENE_LABELS[row.scene]()) : $L('Not shown in the preview'))
      const color = row.blocked ? BLOCKED : shows ? props.accent : theme().os(0.55)
      ty += dp(4)
      line('status', text, dp(12.5), dp(19), 2, color, color)
    }
    const inner = Math.max(CARD_MIN, ty, optionsH)
    out.h = inner + 2 * CARD_PAD_Y
    out.lines.forEach((l) => (l.y += CARD_PAD_Y + (inner - ty) / 2))
    out.options.forEach((o) => (o.y += CARD_PAD_Y + (inner - optionsH) / 2))
    out.optionsX = CARD_PAD_X + innerW - w
    return out
  })
  const cardOn = () => !!card() && !props.hidden
  const cardH = () => (card() ? card().h : 1)
  // The part of the display Settings leave free, which the scene's screen fits.
  const free = createMemo(() => {
    const x = props.left - 10
    return { x, y: props.top + BAR_H + dp(5), w: 1920 - x }
  })
  const view = () => (props.hidden ? { x: 0, y: 0, w: 1920 } : free())
  // The settings with the picker's focused value over them.
  const withTried = createMemo(() => {
    const tried = props.tried
    const key = tried && Object.keys(tried)[0]
    return key ? { ...props.settings, ...triedOverrides({ key, value: tried[key] }) } : props.settings
  })
  // A setting the preview doesn't show leaves it on what the last one drew.
  const drawnRow = createMemo((before) => (props.row && props.row.key && !sceneOfRow(props.row) ? before : props.row))
  const stagePick = createMemo(() => settingsPick(props.drawnScene, drawnRow(), withTried()), undefined, { equals: sameFields })
  // Home's own rows, loaded and laid out with the value being tried, with a notice or caption over
  // the frame.
  const rowOptions = createMemo(() => {
    roTick()
    if (props.drawnScene !== 'home') return null
    const row = drawnRow()
    return rowOptionsHome({
      key: row ? row.key : null,
      s: withTried(),
      focusRowId: row ? row.rowId || null : null,
      hasMultipleServers: !!props.multiServer,
      libraries: store.libraries || [],
      onChange: () => setRoTick(roTick() + 1),
    })
  })
  const stageRows = createMemo(() => (rowOptions() ? rowOptions().rows : null))
  // A notice covers the whole screen, and a caption sits over the card.
  const notice = createMemo(() => {
    const text = rowOptions() && rowOptions().notice
    if (!text) return null
    const { x, y, w } = view()
    const textW = dp(380)
    const lh = NOTE_FS * 1.45
    const h = lineCount(text, NOTE_FS, 'bold', textW) * lh
    return { text, x: x + (w - textW) / 2, y: y + ((w * 9) / 16 - h) / 2 + cssShift(NOTE_FS), w: textW, lh }
  })
  const caption = createMemo(() => {
    const text = rowOptions() && !rowOptions().notice && rowOptions().caption
    if (!text) return null
    const textW = maxW() - 2 * CARD_PAD_X
    const lh = NOTE_FS * 1.4
    const h = 2 * dp(8) + lineCount(text, NOTE_FS, 'regular', textW) * lh
    return { text, y: props.bottom - h - (cardOn() ? cardH() + dp(8) : 0), h, ty: dp(8) + cssShift(NOTE_FS), textW, lh }
  })
  // The music style and the book settings draw the first music or book library, and everything else
  // the first video library, or else the music one, or else the book one.
  const library = createMemo(() => {
    const libs = store.libraries
    const key = drawnRow() ? drawnRow().key : null
    const video = firstLibrary(libs, ['movies', 'tvshows'])
    const music = firstLibrary(libs, ['music'])
    const books = firstLibrary(libs, ['books', 'audiobooks'])
    return (key === 'musicLibraryStyle' && music) || ((key === 'bookLibraryStyle' || key === 'showBookDiscoverTab') && books) || video || music || books
  })
  const options = keyed(() => (card() ? card().options : []), (o) => o.k, sameFields)
  const lines = keyed(() => (card() ? card().lines : []), (l) => l.k, sameFields)
  const chipLit = (c) => active() && c.i === cur()
  const chipOn = (c) => c.id === props.scene
  // Home writes its rows as each section loads, and the preview draws every write.
  onCleanup(onHomeRowsShown(() => setRoTick(roTick() + 1)))

  const pick = (i) => {
    setCur(i)
    showChip(i)
    const chip = chips()[i]
    if (chip && chip.id !== TOGGLE && props.onPickScene) props.onPickScene(chip.id)
  }
  const press = () => {
    const chip = chips()[cur()]
    if (chip && chip.id === TOGGLE) props.onToggleHidden()
    else pick(cur())
    return true
  }
  // The chips scroll to the focused one, so the Magic Remote's cursor rings a chip and a click
  // focuses the chips (onPointerChips) and presses it (app/pointer.js).
  const clickChip = (i) => {
    if (!chips()[i]) return false
    if (!active() && props.onPointerChips) props.onPointerChips()
    setCur(i)
    press()
    return false
  }
  const leave = () => {
    if (props.hidden) props.onToggleHidden()
    else if (props.onLeaveChips) props.onLeaveChips()
    return true
  }
  return (
    <view
      ref={(n) => props.ref && props.ref(n)}
      width={1920}
      height={1080}
      onFocusChanged={(has) => {
        setActive(has)
        if (!has) return
        const at = chips().findIndex((c) => c.id === props.scene)
        setCur(at < 0 ? 0 : at)
        showChip(cur())
      }}
      onLeft={() => {
        if (cur() > 0) pick(cur() - 1)
        else if (!props.hidden) leave()
        return true
      }}
      onRight={() => {
        if (cur() < chips().length - 1) pick(cur() + 1)
        return true
      }}
      onDown={() => true}
      onUp={() => true}
      onEnter={press}
      onBack={leave}
    >
      <view width={1920} height={1080}>
        <PreviewStage
          w={1920}
          h={1080}
          fit={props.hidden ? null : free()}
          pick={stagePick()}
          settings={withTried()}
          library={library()}
          homeRows={stageRows()}
        />
        <view>
          <Show when={notice()}>
            {(nt) => (
              <view width={1920} height={1080} color="#000000b3">
                <text
                  fontFamily={fontFor(nt().text, 'bold')}
                  fontSize={NOTE_FS}
                  lineHeight={nt().lh}
                  x={nt().x}
                  y={nt().y}
                  maxWidth={nt().w}
                  contain="width"
                  textAlign="center"
                  color={theme().onSurface}
                >
                  {nt().text}
                </text>
              </view>
            )}
          </Show>
        </view>
        <view>
          <Show when={caption()}>
            {(cp) => (
              <view x={x0()} y={cp().y} width={maxW()} height={cp().h} borderRadius={dp(12)} color="#000000b8">
                <text fontFamily={fontFor(cp().text)} fontSize={NOTE_FS} lineHeight={cp().lh} x={CARD_PAD_X} y={cp().ty} maxWidth={cp().textW} color={theme().os(0.85)}>
                  {cp().text}
                </text>
              </view>
            )}
          </Show>
        </view>
      </view>

      <view x={RIGHT - bar().w} y={props.top} width={bar().w} height={BAR_H}>
        <view width={bar().w} height={BAR_H} borderRadius={BAR_H / 2} color={props.glass} border={edge()} />
        <text fontFamily={bold()} fontSize={LABEL_FS} letterSpacing={2} lineHeight={33} x={2 * CHIP_CLIP} y={(BAR_H - 33) / 2 + cssShift(LABEL_FS)} color={theme().os(0.6)}>
          {bar().label}
        </text>
        <view x={bar().chipsX - CHIP_CLIP} width={bar().boxW + 2 * CHIP_CLIP} height={BAR_H} clipping>
          <For each={chipList.keys()}>
            {(k) => {
              const c = chipList.item(k)
              return (
                <view x={c().x + CHIP_CLIP} y={CHIP_CLIP} width={c().w} height={CHIP_H}>
                  <view width={c().w} height={CHIP_H} borderRadius={CHIP_R} color={chipLit(c()) ? theme().onSurface : chipOn(c()) ? props.accent : NONE} />
                  <view width={c().w} height={CHIP_H} borderRadius={CHIP_R} color={NONE} border={{ width: 1, color: hex(theme().os(0.3)) }} alpha={c().id === TOGGLE && !chipLit(c()) ? 1 : 0} />
                  <text
                    fontFamily={bold()}
                    fontSize={bar().fs}
                    x={c().w / 2}
                    mountX={0.5}
                    y={9.45}
                    lineHeight={33}
                    color={chipLit(c()) ? theme().page : chipOn(c()) ? theme().onAccent : theme().os(0.78)}
                  >
                    {c().label}
                  </text>
                </view>
              )
            }}
          </For>
          <view
            width={bar().boxW + 2 * CHIP_CLIP}
            height={BAR_H}
            pointerItems={() => chips().map((c) => ({ x: c.x + CHIP_CLIP, y: CHIP_CLIP, w: c.w, h: CHIP_H, r: CHIP_R }))}
            pointerItemRing
            onPointerItemClick={(_, i) => clickChip(i)}
          />
        </view>
      </view>

      <view x={x0()} y={props.bottom - cardH()} width={maxW()} height={cardH()} alpha={cardOn() ? 1 : 0} transition={fx('alpha', highMs(FADE_MS))}>
        <view width={maxW()} height={cardH()} borderRadius={RADIUS} color={props.glass} border={edge()} />
        <view>
          <For each={lines.keys()}>
            {(k) => {
              const l = lines.item(k)
              return (
                <view x={CARD_PAD_X} y={l().y}>
                  <view y={(l().lh - 11.69) / 2} width={11.69} height={11.69} borderRadius={5.85} color={l().dot || NONE} />
                  <text
                    fontFamily={fontFor(l().text, l().weight)}
                    fontSize={l().size}
                    lineHeight={l().lh}
                    x={l().x}
                    y={cssShift(l().size)}
                    maxWidth={l().w}
                    maxLines={l().lines}
                    color={l().color}
                  >
                    {l().text}
                  </text>
                </view>
              )
            }}
          </For>
        </view>
        <view x={card() ? card().optionsX : 0}>
          <For each={options.keys()}>
            {(k) => {
              const o = options.item(k)
              return (
                <view x={o().x} y={o().y} width={o().w} height={CHIP_H}>
                  <view width={o().w} height={CHIP_H} borderRadius={CHIP_R} color={theme().os(0.06)} border={edge()} alpha={o().live || o().saved ? 0 : 1} />
                  <view width={o().w} height={CHIP_H} borderRadius={CHIP_R} color={theme().os(0.06)} border={{ width: 1, color: hex(props.accent) }} alpha={o().saved ? 1 : 0} />
                  <view width={o().w} height={CHIP_H} borderRadius={CHIP_R} color={props.accent} alpha={o().live ? 1 : 0} />
                  <text fontFamily={fontFor(o().label, 'bold')} fontSize={CHIP_FS} x={OPTION_PAD + 1} y={9.45} lineHeight={33} color={o().live ? theme().onAccent : theme().onSurface}>
                    {o().label}
                  </text>
                  <text fontFamily={bold()} fontSize={dp(10)} x={o().tagX} y={9.1} lineHeight={33} color={theme().os(0.7)} alpha={o().saved ? 1 : 0}>
                    {$L('Saved').toUpperCase()}
                  </text>
                </view>
              )
            }}
          </For>
        </view>
      </view>
    </view>
  )
}
