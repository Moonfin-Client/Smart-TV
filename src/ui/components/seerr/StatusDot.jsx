import { hex } from '../../color.js'

// A card's Seerr status mark from look.js statusDot(), `size` across at `x`, `y`. It stays built and
// hidden while `dot` is null, so a card whose status comes and goes keeps its node.
export default function StatusDot(props) {
  const d = () => props.dot
  return (
    <view
      alpha={d() ? 1 : 0}
      x={props.x}
      y={props.y}
      width={props.size}
      height={props.size}
      borderRadius={props.size / 2}
      color={d() ? d().fill : '#00000000'}
      border={{ width: 1.5, color: hex(d() ? d().ring : '#00000000') }}
    >
      <view
        x={d() ? d().iconAt : 0}
        y={d() ? d().iconAt : 0}
        width={d() ? d().iconSize : 0}
        height={d() ? d().iconSize : 0}
        src={d() ? `icons/${d().icon}.webp` : undefined}
        color={d() ? d().iconColor : '#00000000'}
      />
    </view>
  )
}
