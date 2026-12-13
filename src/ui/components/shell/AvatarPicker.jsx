import $L from '../../../services/i18n.js'
import { Show, createMemo, createSignal, onCleanup, onMount } from 'solid-js'
import Grid from '../Grid.jsx'
import Spinner from '../Spinner.jsx'
import { theme } from '../../theme.js'
import { hex } from '../../color.js'
import { tx } from '../../fx.js'
import { faceDy, fontFor, textWidth, uiFont } from '../../text.js'
import { motion } from '../account/look.js'
import { fontsReady, navUser } from '../nav/navKit.js'
import { getStore } from '../../../state/store.js'
import { applyAvatar, avatarThumbUrl, loadAvatarPack } from '../../../state/avatars.js'

// Choose an avatar, opened from the account menu: the pack's People and Animals tabs over a grid of round
// avatars, a large preview of the focused one and the user's picture now. OK sets the focused avatar as the
// user's own picture and says how that went, and Back calls onClose() with nothing changed. It takes focus as
// it mounts and keeps every key.
const X = 96
const TOP = 80
const SIDE_W = 520
const GRID_X = X + SIDE_W + 96
const GRID_Y = TOP + 60 + 40
const GRID_H = 1080 - TOP - GRID_Y
const COLS = 6
// A 162px column with its 28px gap, and a 156px tile with its 32px gap.
const CELL_W = 190
const CELL_H = 188
const TILE = 156
const FACE = 144
// Room inside the clip for a focused tile's growth and the theme's focus ring.
const PAD = 16
const PREVIEW = 320
const PREVIEW_Y = TOP + 99 + 40
const CURRENT = 88
const CURRENT_Y = PREVIEW_Y + PREVIEW + 40
const HINT_H = 44
const HINT_Y = 1080 - TOP - 2 * HINT_H - 16
const TAB_H = 60
const NONE = '#00000000'
const COVER = { resizeMode: { type: 'cover' } }
const GROW = tx({ scale: { duration: motion ? 150 : 0, easing: 'ease' } })

function AvatarTile(props) {
  const c = () => props.card || {}
  const ring = () => theme().focusRing
  return (
    <view x={(CELL_W - 28 - TILE) / 2} width={TILE} height={TILE} pivot={0.5} scale={props.focused ? 1.1 : 1} transition={GROW}>
      <view
        x={(TILE - FACE) / 2}
        y={(TILE - FACE) / 2}
        width={FACE}
        height={FACE}
        borderRadius={FACE / 2}
        src={c().id ? props.opts.thumb(c().id) : undefined}
        textureOptions={COVER}
      />
      <view
        x={-ring()}
        y={-ring()}
        width={TILE + 2 * ring()}
        height={TILE + 2 * ring()}
        borderRadius={TILE / 2 + ring()}
        color={NONE}
        border={{ width: ring(), color: hex(theme().focus) }}
        alpha={props.focused ? 1 : 0}
      />
      <view width={TILE} height={TILE} pointerRing={TILE / 2} onPointerClick={props.onPointerClick} />
    </view>
  )
}

export default function AvatarPicker(props) {
  const user = navUser(getStore())
  const [pack, setPack] = createSignal(null)
  const [loadFailed, setLoadFailed] = createSignal(false)
  const [tab, setTab] = createSignal('people')
  const [shown, setShown] = createSignal(null)
  const [tabsFocused, setTabsFocused] = createSignal(false)
  const [busy, setBusy] = createSignal(false)
  const [result, setResult] = createSignal('')
  const measured = fontsReady()
  let root
  let tabs
  let grid
  const t = () => theme()
  const list = () => (pack() ? pack()[tab()] : [])
  const opts = { thumb: (id) => avatarThumbUrl(id, pack().version) }

  // A pack that arrives after Back closed the picker mustn't pull focus back to it.
  let closed = false
  onCleanup(() => (closed = true))
  onMount(() => {
    root.setFocus()
    loadAvatarPack().then(
      (found) => {
        if (closed) return
        if (!found.people.length && !found.animals.length) return setLoadFailed(true)
        setPack(found)
        if (!found.people.length) setTab('animals')
        setShown(list()[0])
        root.setFocus()
      },
      (e) => {
        console.warn('[avatars] loading the pack failed', e)
        setLoadFailed(true)
      },
    )
  })

  const showTab = (id) => {
    if (tab() === id || !pack() || !pack()[id].length) return
    setTab(id)
    if (grid) grid.reset()
    setShown(list()[0])
  }
  const focusGrid = () => {
    if (grid) grid.setFocus()
    return true
  }
  // One upload at a time. Back while one is out leaves it to finish.
  const apply = async (avatar) => {
    if (busy() || !avatar) return
    setBusy(true)
    setResult('')
    const ok = await applyAvatar(avatar, pack().version)
    setBusy(false)
    setResult(ok ? 'done' : 'failed')
  }

  const tabList = createMemo(() => {
    measured()
    let x = 0
    return [
      { id: 'people', label: $L('People') },
      { id: 'animals', label: $L('Animals') },
    ].map((p) => {
      const w = textWidth(p.label, 24, 'bold') + 64
      const out = { ...p, x, w }
      x += w + 16
      return out
    })
  })
  const hints = createMemo(() => {
    measured()
    return [
      { key: $L('OK'), label: $L('Use this avatar') },
      { key: $L('Back'), label: $L('Keep your current picture') },
    ].map((h, i) => ({ ...h, y: HINT_Y + i * (HINT_H + 16), w: Math.max(72, textWidth(h.key, 22, 'bold') + 28) }))
  })
  const status = () => (result() === 'done' ? $L('Profile picture updated') : result() === 'failed' ? $L("Couldn't update the profile picture") : '')

  return (
    <view
      ref={(n) => {
        root = n
        if (props.ref) props.ref(n)
      }}
      width={1920}
      height={1080}
      color={t().page}
      forwardFocus={() => !!grid && focusGrid()}
      onBack={() => {
        if (props.onClose) props.onClose()
        return true
      }}
      onKeyPress={() => true}
    >
      <text fontFamily={uiFont('medium')} fontSize={24} lineHeight={29} x={X} y={TOP} color={t().textSecondary}>
        {$L('Profile picture')}
      </text>
      <text fontFamily={uiFont('bold')} fontSize={52} lineHeight={60} x={X} y={TOP + 39} maxWidth={SIDE_W} maxLines={1} color={t().textPrimary}>
        {$L('Choose an avatar')}
      </text>
      <view
        x={X - 6}
        y={PREVIEW_Y - 6}
        width={PREVIEW + 12}
        height={PREVIEW + 12}
        borderRadius={PREVIEW / 2 + 6}
        color={t().variantOnPage}
        border={{ width: 6, color: hex(t().accent) }}
      />
      <view
        x={X}
        y={PREVIEW_Y}
        width={PREVIEW}
        height={PREVIEW}
        borderRadius={PREVIEW / 2}
        src={shown() ? opts.thumb(shown().id) : undefined}
        textureOptions={COVER}
      />

      <view x={X} y={CURRENT_Y} width={CURRENT} height={CURRENT} borderRadius={CURRENT / 2} color={t().accent} alpha={user.avatar() ? 0 : 1}>
        <text
          fontFamily={fontFor(user.initial(), 'bold')}
          fontSize={40}
          lineHeight={40}
          x={CURRENT / 2}
          y={(CURRENT - 40) / 2 + faceDy(40)}
          mountX={0.5}
          color={t().onAccent}
        >
          {user.initial()}
        </text>
      </view>
      <view>
        {/* A fresh node per picture, since webOS once left a swapped src loaded but never drawn. */}
        <Show when={user.avatar()} keyed>
          {(src) => (
            <view x={X} y={CURRENT_Y} width={CURRENT} height={CURRENT} borderRadius={CURRENT / 2} src={src} textureOptions={COVER} />
          )}
        </Show>
      </view>
      <view>
        <Show when={busy()}>
          <view x={X} y={CURRENT_Y} width={CURRENT} height={CURRENT} borderRadius={CURRENT / 2} color={t().scrimA(0.6)} />
          <Spinner x={X + (CURRENT - 48) / 2} y={CURRENT_Y + (CURRENT - 48) / 2} size={48} />
        </Show>
      </view>
      <text fontFamily={uiFont('bold')} fontSize={24} lineHeight={29} x={X + CURRENT + 20} y={CURRENT_Y + 14} color={t().textPrimary}>
        {$L('Your picture now')}
      </text>
      <text
        fontFamily={uiFont()}
        fontSize={22}
        lineHeight={27}
        x={X + CURRENT + 20}
        y={CURRENT_Y + 47}
        maxWidth={SIDE_W - CURRENT - 20}
        maxLines={1}
        color={result() === 'failed' ? t().error : t().textSecondary}
      >
        {status() || ' '}
      </text>

      {hints().map((h) => (
        <view x={X} y={h.y} width={SIDE_W} height={HINT_H}>
          <view width={h.w} height={HINT_H} borderRadius={8} color={t().variantOnPage} />
          <text fontFamily={uiFont('bold')} fontSize={22} lineHeight={27} x={h.w / 2} y={8.5} mountX={0.5} color={t().textPrimary}>
            {h.key}
          </text>
          <text fontFamily={uiFont()} fontSize={22} lineHeight={27} x={h.w + 16} y={8.5} color={t().textSecondary}>
            {h.label}
          </text>
        </view>
      ))}

      <view
        ref={tabs}
        x={GRID_X}
        y={TOP}
        width={SIDE_W}
        height={TAB_H}
        onFocusChanged={setTabsFocused}
        onLeft={() => {
          showTab('people')
          return true
        }}
        onRight={() => {
          showTab('animals')
          return true
        }}
        onDown={focusGrid}
        onEnter={focusGrid}
      >
        {tabList().map((p) => {
          const on = () => tab() === p.id
          return (
            <view x={p.x} width={p.w} height={TAB_H}>
              <view
                x={-8}
                y={-8}
                width={p.w + 16}
                height={TAB_H + 16}
                borderRadius={TAB_H / 2 + 8}
                color={NONE}
                border={{ width: 4, color: hex(t().focus) }}
                alpha={tabsFocused() && on() ? 1 : 0}
              />
              <view width={p.w} height={TAB_H} borderRadius={TAB_H / 2} color={on() ? t().textPrimary : t().variantOnPage} />
              <text fontFamily={uiFont('bold')} fontSize={24} lineHeight={29} x={32} y={15.5} color={on() ? t().page : t().textPrimary}>
                {p.label}
              </text>
              <view width={p.w} height={TAB_H} pointerRing={TAB_H / 2} onPointerClick={() => showTab(p.id)} />
            </view>
          )
        })}
      </view>

      <view
        x={GRID_X - PAD}
        y={GRID_Y - PAD}
        width={COLS * CELL_W - 28 + 2 * PAD}
        height={GRID_H + 2 * PAD}
        clipping
        onUp={() => {
          tabs.setFocus()
          return true
        }}
      >
        <Show when={list().length}>
          <Grid
            ref={(n) => (grid = n)}
            x={PAD}
            y={PAD}
            items={list()}
            tile={AvatarTile}
            cols={COLS}
            tileW={CELL_W}
            tileH={CELL_H}
            gap={CELL_H - TILE}
            viewH={GRID_H}
            opts={opts}
            onGridFocus={(avatar) => setShown(avatar)}
            onGridSelect={(avatar) => apply(avatar)}
          />
        </Show>
      </view>
      <view>
        <Show when={!pack() && !loadFailed()}>
          <Spinner x={GRID_X + (COLS * CELL_W - 28 - 64) / 2} y={GRID_Y + 200} size={64} />
        </Show>
      </view>
      <view>
        <Show when={loadFailed()}>
          <text fontFamily={uiFont()} fontSize={26} lineHeight={33} x={GRID_X} y={GRID_Y + 40} maxWidth={COLS * CELL_W - 28} maxLines={2} color={t().textSecondary}>
            {$L('Could not load this. Check your connection and try again.')}
          </text>
        </Show>
      </view>
    </view>
  )
}
