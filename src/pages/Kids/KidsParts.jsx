import { hex } from '../../ui/color.js'
import { fontFor, textWidth } from '../../ui/text.js'
import { navOnLeft, sideNavRoom } from '../../ui/theme.js'
import { getServerUrl } from '../../services/jellyfinApi.js'
import { getImageUrl } from '../../utils/helpers.js'
import { KIDS_COLORS as K } from '../../utils/kidsMode.js'

// What the Kids Mode screens share: where the page starts beside the nav, a show as a big round
// picture in a colored ring, and a big rounded button with a picture and a word.

export const COVER = { resizeMode: { type: 'cover' } }
const WHITE = hex('#ffffffff')

// Left of the classic sidebar's rail or Reel and Mosaic's control, and under a top bar.
export const kidsEdges = () => {
  const room = sideNavRoom()
  return { left: room === 'rail' ? 176 : room === 'control' ? 120 : 84, top: navOnLeft() ? 48 : 130, right: 84 }
}

export const posterUrl = (item, maxHeight) => {
  const tag = item && item.ImageTags && item.ImageTags.Primary
  return tag ? getImageUrl(item._serverUrl || getServerUrl(), item.Id, 'Primary', { maxHeight, quality: 90, tag }) : ''
}

// The theme's thin focus line gets lost against the colored rings, so a focused face turns its ring
// white and grows.
export function KidsFace(props) {
  const ring = () => (props.size > 180 ? 8 : 6)
  return (
    <view x={props.x} y={props.y} width={props.size} height={props.size + 60} onPointerOver={props.onPointerOver}>
      <view width={props.size} height={props.size} pivot={0.5} scale={props.focused ? 1.1 : 1} transition={{ scale: { duration: 150, easing: 'ease-out' } }}>
        <view width={props.size} height={props.size} borderRadius={props.size / 2} color={K.panel} />
        <view
          alpha={props.src ? 0 : 1}
          x={props.size * 0.3}
          y={props.size * 0.3}
          width={props.size * 0.4}
          height={props.size * 0.4}
          src={props.icon || 'icons/nav_tv_rounded.webp'}
          color={K.muted}
        />
        <view alpha={props.src ? 1 : 0} width={props.size} height={props.size} borderRadius={props.size / 2} src={props.src || undefined} textureOptions={COVER} />
        <view
          width={props.size}
          height={props.size}
          borderRadius={props.size / 2}
          color="#00000001"
          border={{ width: props.focused ? ring() + 3 : ring(), color: props.focused ? WHITE : hex(props.ring) }}
        />
      </view>
      <text
        y={props.size + 14}
        fontFamily={fontFor(props.name || '', 'bold')}
        fontSize={props.fontSize || 30}
        maxWidth={props.size + 40}
        x={-20}
        contain="width"
        textAlign="center"
        maxLines={1}
        color={K.text}
      >
        {props.name || ''}
      </text>
    </view>
  )
}

// A pill is as wide as its picture and word.
export const pillWidth = (label, h) => Math.round(h * 0.19 + h * 0.69 + h * 0.16 + textWidth(label, h * 0.34, 'bold') + h * 0.44)

export function KidsPill(props) {
  const h = () => props.h || 96
  const dot = () => h() * 0.69
  const fg = () => (props.lit ? K.onAccent : K.text)
  return (
    <view
      x={props.x}
      y={props.y}
      width={props.w}
      height={h()}
      borderRadius={h() / 2}
      color={props.lit ? K.accent : K.panel}
      border={{ width: props.focused ? 5 : 0, color: WHITE }}
      onPointerOver={props.onPointerOver}
    >
      <view x={h() * 0.19} y={(h() - dot()) / 2} width={dot()} height={dot()} borderRadius={dot() / 2} color={props.lit ? K.background : K.key} />
      <view x={h() * 0.19 + dot() * 0.2} y={(h() - dot() * 0.6) / 2} width={dot() * 0.6} height={dot() * 0.6} src={props.icon} color={K.text} />
      <text x={h() * 0.19 + dot() + h() * 0.16} y={(h() - h() * 0.34 * 1.2) / 2} fontFamily={fontFor(props.label, 'bold')} fontSize={h() * 0.34} lineHeight={h() * 0.34 * 1.2} color={fg()}>
        {props.label}
      </text>
    </view>
  )
}

// How far into an item the child got, as a thick accent bar.
export function KidsProgress(props) {
  const done = () => {
    const it = props.item || {}
    const run = it.RunTimeTicks || 0
    const at = (it.UserData && it.UserData.PlaybackPositionTicks) || 0
    return run > 0 ? Math.min(1, Math.max(0, at / run)) : 0
  }
  return (
    <view x={props.x} y={props.y} width={props.w} height={props.h} borderRadius={props.h / 2} color="#161936d9">
      <view alpha={done() > 0 ? 1 : 0} width={Math.max(props.h, props.w * done())} height={props.h} borderRadius={props.h / 2} color={K.accent} />
    </view>
  )
}

export const hasProgress = (it) => Boolean(it && it.UserData && it.UserData.PlaybackPositionTicks > 0)
