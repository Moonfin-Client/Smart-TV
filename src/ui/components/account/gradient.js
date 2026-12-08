// A CSS box-shadow as a node placed under the box. The renderer's shadow takes CSS's own values
// (see glowShadow in ui/theme.js), so the node is the box itself.
export const cssShadow = (w, h, r, { x = 0, y = 0, blur = 0, spread = 0, color }) => ({
  x: 0,
  y: 0,
  w,
  h,
  r: Math.max(0, Math.min(r, w / 2, h / 2)),
  shadow: { color, x, y, blur, spread },
})
