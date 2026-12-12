import { Show, createEffect, createMemo, createSignal, on } from 'solid-js'
import $L from '../../../services/i18n.js'
import { fontFor, textWidth } from '../../text.js'
import { hex } from '../../color.js'
import { KIDS_COLORS as K } from '../../../utils/kidsMode.js'

// Past this share of the episode the bar says it's almost done.
const ALMOST_DONE_AT = 0.7

const PANEL = '#0e1028db'
const PILL = '#0e1028cc'
const TRACK = '#3a3f78ff'
const SWITCH_OFF = '#5a6099ff'
const UP_NEXT = '#c5c9eeff'
const WHITE = hex('#ffffffff')
const RING_DIM = hex('#ffffff4d')
const FADE = { duration: 300, easing: 'ease' }
const GROW = { duration: 150, easing: 'ease-out' }
const COVER = { resizeMode: { type: 'cover' } }

// A 1280 by 720 board at 1.5 times: the top row 84 in and 48 down, and the bottom panel 84 in and
// 48 up with the bar over the three big buttons, the words switch to their left and Up next to their right.
const EDGE = 84
const TOP = 48
const ROW_H = 96
const PANEL_Y = 678
const PANEL_H = 354
const IN_X = 132
const IN_W = 1656
const BAR_Y = 714
const STAR = 66
const BTN_Y = 810
const SIDE_W = 537
const SMALL = 120
const PLAY = 156
const RING = 186
const BACK_X = 705
const RING_X = BACK_X + SMALL + 42
const FORWARD_X = RING_X + RING + 42
const LABEL = 33
const TITLE = 39

const label = (str, size, x, y, color, maxWidth) => (
  <text x={x} y={y} fontFamily={fontFor(str || '', 'bold')} fontSize={size} lineHeight={size * 1.2} maxWidth={maxWidth} maxLines={1} color={color || K.text}>
    {str || ' '}
  </text>
)

// A big button that turns its edge white and grows a little while focused.
function KidButton(props) {
  return (
    <view x={props.x} y={props.y} width={props.w} height={props.h} pivot={0.5} scale={props.focused ? 1.08 : 1} transition={{ scale: GROW }} onPointerOver={props.onPointerOver}>
      <view width={props.w} height={props.h} borderRadius={props.r} color={props.color} />
      {props.children}
      <view width={props.w} height={props.h} borderRadius={props.r} color="#00000001" alpha={props.focused ? 1 : 0} border={{ width: 6, color: WHITE }} />
    </view>
  )
}

// The player controls in Kids Mode: Home, the show, the spoken language, a thick bar with a star and no
// clock, three big buttons, a switch for words on screen and the next episode. There's no seek bar.
// Props: shown, dim, head ({ logo, name, episode }), progress, paused, words (null, or { on }), language
// (null or the spoken language's own name), next (null or { title, image, number }), and onKidsAction(action)
// for 'home', 'language', 'words', 'rewind', 'playPause', 'forward' and 'next'. onKidsKey runs on every key
// and onKidsPointer when the cursor lands on a button. Left and Right walk the bottom row and stop at its ends,
// Up from it goes to Home, and arrows never land on anything hidden. The node has setRow and focusRow, which
// both put focus back on Play, and warmAt, which does nothing.
export default function KidsPlayerOsd(props) {
  const [at, setAt] = createSignal('playPause')
  const [active, setActive] = createSignal(false)
  const [logoW, setLogoW] = createSignal(0)

  // A new show's logo is measured again.
  createEffect(on(() => props.head && props.head.logo, (url, was) => url !== was && setLogoW(0), { defer: true }))

  const row = createMemo(() => [props.words ? 'words' : null, 'rewind', 'playPause', 'forward', props.next ? 'next' : null].filter(Boolean))
  const top = createMemo(() => (props.language ? ['home', 'language'] : ['home']))
  // A button that went away takes focus back to Play.
  const cur = () => (row().indexOf(at()) >= 0 || top().indexOf(at()) >= 0 ? at() : 'playPause')
  const lit = (key) => active() && cur() === key

  const homeW = () => 30 + 36 + 12 + textWidth($L('Home'), LABEL, 'bold') + 42
  const langW = () => (props.language ? 30 + 39 + 15 + textWidth(props.language, LABEL, 'bold') + 36 : 0)
  const head = createMemo(() => {
    const h = props.head || {}
    const x = EDGE + homeW() + 30
    const max = (props.language ? 1920 - EDGE - langW() - 30 : 1920 - EDGE) - x
    const logo = !!h.logo && logoW() > 0
    const nameW = logo ? Math.min(270, logoW()) : Math.min(textWidth(h.name || '', TITLE, 'bold'), max - 66)
    const episode = h.episode || ''
    const epX = 30 + nameW + 21
    const epW = episode ? Math.max(0, Math.min(textWidth(episode, TITLE, 'bold'), max - epX - 36)) : 0
    return { x, logo, nameW, episode, epX, epW, w: episode && epW > 0 ? epX + epW + 36 : 30 + nameW + 36 }
  })
  const almost = () => (props.progress || 0) >= ALMOST_DONE_AT
  const barW = () => (almost() ? IN_W - 36 - textWidth($L('Almost done!'), LABEL, 'bold') : IN_W)
  const p = () => Math.max(0, Math.min(1, props.progress || 0))
  const wordsW = () => Math.min(SIDE_W, 33 + 42 + 18 + textWidth($L('Words on screen'), LABEL, 'bold') + 18 + 84 + 21)
  const next = createMemo(() => {
    const n = props.next
    if (!n) return null
    const numW = n.number != null ? 21 + 72 : 0
    const eyebrow = $L('Up next').toUpperCase()
    const colW = Math.min(330, SIDE_W - 177 - numW - 18, Math.max(textWidth(eyebrow, 22.5, 'bold'), textWidth(n.title, LABEL, 'bold')))
    const w = 177 + colW + numW + 18
    return { ...n, eyebrow, colW, w, x: IN_X + IN_W - w }
  })

  const go = (key) => {
    setAt(key)
    return true
  }
  const step = (by) => {
    const r = row()
    const i = r.indexOf(cur()) + by
    if (i >= 0 && i < r.length) setAt(r[i])
    return true
  }
  const key = () => props.onKidsKey && props.onKidsKey()
  const point = (k) => () => {
    if (props.onKidsPointer) props.onKidsPointer()
    setAt(k)
  }

  return (
    <view
      ref={(n) => {
        n.setRow = () => setAt('playPause')
        n.focusRow = () => setAt('playPause')
        n.warmAt = () => {}
        if (props.ref) props.ref(n)
      }}
      width={1920}
      height={1080}
      transition={{ alpha: FADE }}
      alpha={props.shown ? props.dim || 1 : 0}
      onFocusChanged={setActive}
      onUp={() => {
        key()
        return row().indexOf(cur()) >= 0 ? go('home') : true
      }}
      onDown={() => {
        key()
        return top().indexOf(cur()) >= 0 ? go('playPause') : true
      }}
      onLeft={() => {
        key()
        if (cur() === 'language') return go('home')
        return cur() === 'home' ? true : step(-1)
      }}
      onRight={() => {
        key()
        if (cur() === 'home') return props.language ? go('language') : true
        return cur() === 'language' ? true : step(1)
      }}
      onEnter={() => {
        key()
        props.onKidsAction(cur())
        return true
      }}
    >
      <KidButton x={EDGE} y={TOP} w={homeW()} h={ROW_H} r={48} color={PILL} focused={lit('home')} onPointerOver={point('home')}>
        <view x={30} y={30} width={36} height={36} src="icons/chevron_left_rounded.webp" color={K.text} />
        {label($L('Home'), LABEL, 78, (ROW_H - LABEL * 1.2) / 2)}
      </KidButton>

      <view x={head().x} y={TOP} width={head().w} height={ROW_H} borderRadius={48} color={PILL}>
        <view alpha={head().logo ? 1 : 0} x={30} y={21} width={head().nameW} height={54} src={(props.head && props.head.logo) || undefined} textureOptions={{ resizeMode: { type: 'contain', x: 0, y: 0.5 } }} />
        <view
          alpha={props.head && props.head.logo && !logoW() ? 0.001 : 0}
          width={1}
          height={1}
          src={(props.head && props.head.logo) || undefined}
          onEvent={{
            loaded: (_n, e) => {
              const d = e && e.dimensions
              if (d && d.w && d.h) setLogoW(Math.round((54 * d.w) / d.h))
            },
          }}
        />
        <view alpha={head().logo ? 0 : 1}>{label(props.head && props.head.name, TITLE, 30, (ROW_H - TITLE * 1.2) / 2, K.text, head().nameW)}</view>
        <Show when={head().epW > 0}>{label(head().episode, TITLE, head().epX, (ROW_H - TITLE * 1.2) / 2, K.text, head().epW)}</Show>
      </view>

      <Show when={props.language}>
        <KidButton x={1920 - EDGE - langW()} y={TOP} w={langW()} h={ROW_H} r={48} color={PILL} focused={lit('language')} onPointerOver={point('language')}>
          <view x={30} y={28.5} width={39} height={39} src="icons/language.webp" color={K.text} />
          {label(props.language, LABEL, 84, (ROW_H - LABEL * 1.2) / 2)}
        </KidButton>
      </Show>

      <view x={EDGE} y={PANEL_Y} width={1920 - EDGE * 2} height={PANEL_H} borderRadius={54} color={PANEL} />
      <view x={IN_X} y={BAR_Y + 19.5} width={barW()} height={27} borderRadius={13.5} color={TRACK} />
      <view x={IN_X} y={BAR_Y + 19.5} width={barW() * p()} height={27} borderRadius={13.5} color={K.accent} alpha={p() > 0 ? 1 : 0} />
      <view x={IN_X + Math.max(-STAR / 2, Math.min(barW() - STAR / 2, barW() * p() - STAR / 2))} y={BAR_Y} width={STAR} height={STAR} src="icons/star.webp" color={K.text} />
      <Show when={almost()}>{label($L('Almost done!'), LABEL, IN_X + barW() + 36, BAR_Y + (STAR - LABEL * 1.2) / 2)}</Show>

      <Show when={props.words}>
        <KidButton x={IN_X} y={BTN_Y + (RING - ROW_H) / 2} w={wordsW()} h={ROW_H} r={48} color={K.key} focused={lit('words')} onPointerOver={point('words')}>
          <view x={33} y={27} width={42} height={42} src="icons/closed_caption.webp" color={K.text} />
          {label($L('Words on screen'), LABEL, 93, (ROW_H - LABEL * 1.2) / 2, K.text, wordsW() - 216)}
          <view x={wordsW() - 105} y={24} width={84} height={48} borderRadius={24} color={props.words && props.words.on ? K.accent : SWITCH_OFF}>
            <view x={props.words && props.words.on ? 42 : 6} y={6} width={36} height={36} borderRadius={18} color={K.text} transition={{ x: GROW }} />
          </view>
        </KidButton>
      </Show>

      <KidButton x={BACK_X} y={BTN_Y + (RING - SMALL) / 2} w={SMALL} h={SMALL} r={SMALL / 2} color={K.key} focused={lit('rewind')} onPointerOver={point('rewind')}>
        <view x={30} y={30} width={60} height={60} src="icons/fast_rewind.webp" color={K.text} />
      </KidButton>
      {/* Play's ring is its focus mark, faint until focused, and grows with the button. */}
      <view x={RING_X} y={BTN_Y} width={RING} height={RING} pivot={0.5} scale={lit('playPause') ? 1.08 : 1} transition={{ scale: GROW }} onPointerOver={point('playPause')}>
        <view width={RING} height={RING} borderRadius={RING / 2} color="#00000001" border={{ width: 7.5, color: RING_DIM }} />
        <view width={RING} height={RING} borderRadius={RING / 2} color="#00000001" alpha={lit('playPause') ? 1 : 0} border={{ width: 7.5, color: WHITE }} />
        <view x={15} y={15} width={PLAY} height={PLAY} borderRadius={PLAY / 2} color={K.accent}>
          <view x={36} y={36} width={84} height={84} src={props.paused ? 'icons/play_arrow_rounded.webp' : 'icons/pause.webp'} color={K.onAccent} />
        </view>
      </view>
      <KidButton x={FORWARD_X} y={BTN_Y + (RING - SMALL) / 2} w={SMALL} h={SMALL} r={SMALL / 2} color={K.key} focused={lit('forward')} onPointerOver={point('forward')}>
        <view x={30} y={30} width={60} height={60} src="icons/fast_forward.webp" color={K.text} />
      </KidButton>

      <Show when={next()}>
        {(n) => (
          <KidButton x={n().x} y={BTN_Y + (RING - 120) / 2} w={n().w} h={120} r={36} color={K.key} focused={lit('next')} onPointerOver={point('next')}>
            <view x={12} y={12} width={144} height={96} borderRadius={24} color={TRACK}>
              <view width={144} height={96} borderRadius={24} src={n().image || undefined} textureOptions={COVER} />
            </view>
            {label(n().eyebrow, 22.5, 177, 24, UP_NEXT, n().colW)}
            {label(n().title, LABEL, 177, 54, K.text, n().colW)}
            <Show when={n().number != null}>
              <view x={177 + n().colW + 21} y={24} width={72} height={72} borderRadius={36} color="#00000001" border={{ width: 6, color: hex(K.accent) }}>
                <text y={(72 - 36) / 2} maxWidth={72} fontFamily={fontFor(String(n().number), 'bold')} fontSize={30} lineHeight={36} contain="width" textAlign="center" color={K.text}>
                  {String(n().number)}
                </text>
              </view>
            </Show>
          </KidButton>
        )}
      </Show>
    </view>
  )
}
