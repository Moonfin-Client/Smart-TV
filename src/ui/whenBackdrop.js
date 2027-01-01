import { afterDraw } from './afterDraw.js'

// A backdrop still to come on screen: a picture covering half the screen or more, as the renderer's
// upload order counts it. renderState 8 is the renderer's "in the viewport".
const BACKDROP_AREA = 1036800
const waiting = (t) => {
  const n = t.shownBy
  return (t.state === 'initial' || t.state === 'loading') && !!n && n.renderState === 8 && n.worldAlpha > 0 && n.props.w * n.props.h >= BACKDROP_AREA
}

// Resolves once no backdrop on screen has been waited on for two frames running. The font atlases go
// up right after it, and the logo and icons a few frames later.
export const whenBackdrop = (renderer) =>
  new Promise((resolve) => {
    const tx = renderer.stage.txManager
    let calm = 0
    const check = () => {
      let busy = false
      tx.keyCache.forEach((t) => (busy = busy || waiting(t)))
      calm = busy ? 0 : calm + 1
      if (calm >= 2) resolve()
      else afterDraw(renderer, check)
    }
    afterDraw(renderer, check)
  })
