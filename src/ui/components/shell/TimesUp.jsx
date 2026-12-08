import $L from '../../../services/i18n.js'
import { Show, createMemo, createSignal, onCleanup, onMount } from 'solid-js'
import { theme, shadowColor } from '../../theme.js'
import { hex } from '../../color.js'
import { cssShadow } from '../account/gradient.js'
import { faceDy, fontFor, normalLine, textReady, textWidth, themeSpacing, uiFont } from '../../text.js'
import { shell } from '../../../state/shell/shellState.js'
import { describeBackIn, describeNextAccess } from '../../../state/shell/access.js'
import { getStore } from '../../../state/store.js'
import { navUser } from '../nav/navKit.js'

// Shown when the account is outside the hours its server allows. It covers the whole app, and App
// swallows Back and the arrows while it shows, so Switch User is the only way on. Enter calls
// onTimesUpSwitch() on the holder.

// The app underneath shows through, dimmed by the theme background, as Core does on a TV.
const dim = (bg) => bg.slice(0, 7) + 'db'

const CARD_W = 706
// 20.4px of padding and a 1px border around Chrome's normal line for 26.4px text.
const BTN_H = 20.4 * 2 + 2 + normalLine(26.4)
// The avatar and the gap under it, above the title.
const AVATAR = 96
const TOP = AVATAR + 24
const LINE = 10 + 33

export default function TimesUp(props) {
  const [focused, setFocused] = createSignal(false)
  const [fontsIn, setFontsIn] = createSignal(false)
  onMount(() => textReady().then(() => setFontsIn(true)))
  // The countdown goes down a minute at a time, and "tomorrow" turns into "today" at midnight, so
  // the lines are worked out again as each minute starts. The screen can stay up all night.
  const [minute, setMinute] = createSignal(0)
  let tick
  const nextTick = () => {
    tick = setTimeout(() => {
      setMinute(minute() + 1)
      nextTick()
    }, 60000 - (Date.now() % 60000))
  }
  nextTick()
  onCleanup(() => clearTimeout(tick))
  const user = navUser(getStore())
  const label = $L('Switch User')
  const message = () => {
    const name = getStore().user && getStore().user.Name
    return name ? $L("{name}'s account isn't available right now.").replace('{name}', () => name) : $L("This account isn't available right now.")
  }
  const lines = createMemo(() => {
    minute()
    return { backIn: describeBackIn(shell.nextAccess), resumes: describeNextAccess(shell.nextAccess) }
  })
  // It's drawn in the app's face, so a theme's face moves each line by how it sits.
  const face = createMemo(() => {
    theme()
    return {
      title: uiFont('bold'),
      body: uiFont(),
      spacing: themeSpacing(),
      dy: [faceDy(57.6), faceDy(31.2), faceDy(27.6), faceDy(26.4, true)],
    }
  })
  const box = createMemo(() => {
    fontsIn()
    // A long name can wrap the message onto a second line, and it stops there.
    const wrap = textWidth(message(), 31.2) > 640 ? 33 : 0
    const backInY = 133.5 + TOP + wrap
    const resumesY = backInY + (lines().backIn ? LINE : 0)
    const btnY = 1 + 40 + TOP + 33 + 14 + 33 + wrap + (lines().backIn ? LINE : 0) + (lines().resumes ? LINE : 0) + 30
    const h = btnY + BTN_H + 40 + 1
    const btnW = Math.max(220, textWidth(label, 26.4, 'bold') + 74)
    return { y: (1080 - h) / 2, h, backInY, resumesY, btnY, btnW, btnX: (CARD_W - btnW) / 2 }
  })
  const shadow = () => cssShadow(CARD_W, box().h, 20, { x: 0, y: 24, blur: 50, spread: 0, color: shadowColor('#00000073') })
  const centered = { maxWidth: 640, contain: 'width', textAlign: 'center', lineHeight: 33, color: '#ffffffff' }
  return (
    <view
      ref={props.ref}
      width={1920}
      // A click with the Magic Remote's cursor is its one action, as OK is (app/pointer.js).
      onPointerClick={() => true}
      height={1080}
      alpha={props.show === false ? 0 : 1}
      onFocusChanged={setFocused}
      onEnter={() => {
        if (props.onTimesUpSwitch) props.onTimesUpSwitch()
        return true
      }}
    >
      <view width={1920} height={1080} color={dim(theme().background)} />
      <view x={607} y={box().y}>
        <view
          x={shadow().x}
          y={shadow().y}
          width={shadow().w}
          height={shadow().h}
          borderRadius={shadow().r}
          color="#00000000"
          shadow={shadow().shadow}
        />
        <view width={CARD_W} height={box().h} borderRadius={20} color="#070e1ee6" border={{ width: 1, color: hex('#ffffff29') }} />
        <view x={(CARD_W - AVATAR) / 2} y={41} width={AVATAR} height={AVATAR} borderRadius={AVATAR / 2} color={theme().accent} alpha={user.avatar() ? 0 : 1}>
          <text
            fontFamily={fontFor(user.initial(), 'bold')}
            fontSize={44}
            x={AVATAR / 2}
            y={(AVATAR - 44) / 2 + faceDy(44, true)}
            mountX={0.5}
            lineHeight={1}
            letterSpacing={face().spacing}
            color={theme().onAccent}
          >
            {user.initial()}
          </text>
        </view>
        <view>
          <Show when={user.avatar()}>
            <view
              x={(CARD_W - AVATAR) / 2}
              y={41}
              width={AVATAR}
              height={AVATAR}
              borderRadius={AVATAR / 2}
              src={user.avatar()}
              textureOptions={{ resizeMode: { type: 'cover' } }}
            />
          </Show>
        </view>
        <text {...centered} fontFamily={face().title} fontSize={57.6} x={33} y={46.5 + TOP + face().dy[0]} letterSpacing={face().spacing}>
          {$L("Time's up")}
        </text>
        <text {...centered} maxLines={2} fontFamily={fontFor(message())} fontSize={31.2} x={33} y={91 + TOP + face().dy[1]} letterSpacing={face().spacing} color="#ffffffc2">
          {message()}
        </text>
        <text {...centered} fontFamily={uiFont('bold')} fontSize={27.6} x={33} y={box().backInY + face().dy[2]} letterSpacing={face().spacing} color={theme().accent}>
          {lines().backIn || ' '}
        </text>
        <text {...centered} fontFamily={face().body} fontSize={27.6} x={33} y={box().resumesY + face().dy[2]} letterSpacing={face().spacing} color="#ffffffc2">
          {lines().resumes || ' '}
        </text>
        <view
          x={box().btnX}
          y={box().btnY}
          width={box().btnW}
          height={72.8}
          borderRadius={12}
          color={focused() ? '#4280f7ff' : '#2b6ae5e6'}
          border={{ width: 1, color: hex(focused() ? '#ffffff99' : '#ffffff33') }}
        >
          <text
            fontFamily={face().title}
            fontSize={26.4}
            x={box().btnW / 2}
            y={25.6 + face().dy[3]}
            mountX={0.5}
            lineHeight={1}
            letterSpacing={face().spacing}
            color="#ffffffff"
          >
            {label}
          </text>
        </view>
      </view>
    </view>
  )
}
