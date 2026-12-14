// The canvas's clear color. The canvas clears to transparent so video can play under it, but a page
// whose backdrop is one opaque color across the whole screen can have the clear paint that color
// instead of drawing a full-screen quad of it on every frame: the clear costs the same either way,
// and the quad is a screen of fill (Fire TV, and any TV with little GPU to spare). A backdrop sets
// its color here while it covers the screen and sets null when it doesn't (a hole for video, a
// fade out, another page on top); with no color set the clear goes back to transparent.
import { getRenderer } from '@solidtv/solid'

const fills = new Map()
let applied = 0

const toInt = (hex) => (parseInt(hex.replace('#', '').slice(0, 6), 16) * 256 + 255) >>> 0

export const setClearFill = (owner, hex) => {
  if (hex) fills.set(owner, toInt(hex))
  else fills.delete(owner)
  let color = 0
  for (const c of fills.values()) color = c
  if (color === applied) return
  applied = color
  const r = getRenderer()
  if (r) r.setClearColor(color)
}
