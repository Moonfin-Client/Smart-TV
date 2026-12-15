// What a media bar tree's look changes in placeBar (barTree.js): the space between neighbors, the card's
// padding, and the room each layer of the top overlay sits in, all from the built-in bar's own numbers.
// A layer somewhere the bar puts nothing keeps that bar's margins.
import { alignAt } from '../../../theme/screenLayout.js'
import { acrossOf } from './barTree.js'
import { BOX_INSET, DETAILS_GAP, DOTS_H, RELEASE_GAP, boxBottom, boxPad, boxSide, dotsSpot, logoSpot } from './moonfinLayout.js'
import { CONTENT_W, INSET, makdDotsSpot, makdGap, makdLeft } from './makdLayout.js'
import { BARS, CONTENT as AYA_CONTENT, RELEASE_GAP as AYA_GAP } from './ayaLayout.js'
import { CONTENT as BANNER_CONTENT, DOTS as BANNER_DOTS, bannerGap } from './bannerLayout.js'

const inset = (frame, x, y) => ({ x, y, w: frame.w - x * 2, h: frame.h - y * 2 })

// Moonfin's and MakD's ctx holds left (a sidebar), peek (the peeking row's height) and barH (the bar's
// height), and Moonfin's also edge, its card border's width. Aya's and Banner's holds frame, the box
// their pieces sit in.
const LOOKS = {
  // The logo's column at the logo's spot, a column at the bottom where the info box sits, and the dots
  // where its pill does, on the screen's middle by default
  moonfin: (ctx) => {
    const bannerH = ctx.barH - ctx.peek
    const spot = logoSpot(ctx.left)
    const side = boxSide(ctx.left, ctx.peek, false)
    const bottom = boxBottom(bannerH, false)
    return {
      pad: { x: BOX_INSET + ctx.edge, y: ctx.edge + boxPad(false) },
      // The facts carry the space under them, and the overview sits apart from what's over it
      spacing: (before, after) => (after.block === 'overview' ? DETAILS_GAP : before.block === 'info' ? 0 : RELEASE_GAP),
      room: (child) => {
        if (child.block === 'dots') return { x: spot.x, y: spot.y, w: 1920 - spot.x * 2, h: dotsSpot(bannerH, 0).y + DOTS_H - spot.y }
        const x = alignAt(child.align)[1] > 0 ? side : spot.x
        return { x, y: spot.y, w: 1920 - x * 2, h: bottom - spot.y }
      },
    }
  },
  // The text column 883px wide from MakD's left edge down to its buttons' bottom, and the dots by its
  // right edge, both clear of the nav
  makd: (ctx) => {
    const L = makdLeft(ctx.left)
    const top = ctx.left ? 42 : 130
    const dots = makdDotsSpot(ctx.barH - ctx.peek, 0)
    const bottom = dots.y + dots.h
    return {
      spacing: (before, after) => makdGap(before.block, after.block),
      room: (child) => {
        const across = acrossOf(child)
        if (child.block === 'dots') {
          const x = across > 0 ? 0 : L
          return { x, y: top, w: dots.x - x, h: bottom - top }
        }
        return { x: L + ((1920 - INSET - L - CONTENT_W) * (across + 1)) / 2, y: top, w: CONTENT_W, h: bottom - top }
      },
    }
  },
  // In the frame: the logo's corner, and the slide bars' top right one
  aya: (ctx) => ({
    spacing: () => AYA_GAP,
    room: (child) => (child.block === 'dots' ? inset(ctx.frame, BARS.right, BARS.top) : inset(ctx.frame, AYA_CONTENT.x, AYA_CONTENT.y)),
  }),
  // In the art's box: the content's bottom left corner, and the dots' top right one
  banner: (ctx) => ({
    spacing: (before, after) => bannerGap(after.block),
    room: (child) => (child.block === 'dots' ? inset(ctx.frame, BANNER_DOTS.x, BANNER_DOTS.y) : inset(ctx.frame, BANNER_CONTENT.x, BANNER_CONTENT.y)),
  }),
}

export const lookOf = (look, ctx) => (LOOKS[look] ? LOOKS[look](ctx) : null)
