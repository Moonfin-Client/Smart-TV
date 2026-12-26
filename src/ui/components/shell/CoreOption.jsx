import { theme } from '../../theme.js'
import { roboto } from './MessageMarkdown.js'
import { dp } from './coreFrame.js'

export const OPTION_H = 2 * dp(12) + Math.max(dp(22), dp(15) * 1.17)

// One choice in a CoreDialog's body: an icon and a label over a fill that lights while it's focused.
export default function CoreOption(props) {
  return (
    <view y={props.y} width={props.width} height={OPTION_H} onPointerOver={props.onPointerOver}>
      <view width={props.width} height={OPTION_H} color={props.focused ? theme().os(0.12) : '#00000000'} />
      <view x={dp(24)} y={dp(12)} width={dp(22)} height={dp(22)} src={`icons/${props.icon}.webp`} color={theme().os(0.7)} />
      <text fontFamily={roboto()} fontSize={dp(15)} x={dp(62)} y={26.25} lineHeight={dp(15) * 1.17} color={theme().onSurface}>
        {props.label}
      </text>
    </view>
  )
}
