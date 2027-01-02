// One reusable CPU raster per Tizen player. Oversized cues are drawn as before but
// do not permanently grow the scratch canvas or the reloadable pixel snapshot.
const MAX_PIXELS = 1024 * 1024

export function createSubtitleRaster(makeCanvas = () => document.createElement('canvas')) {
  let scratch = null
  const measureCanvas = () => {
    if (!scratch) scratch = makeCanvas()
    return scratch
  }

  return {
    measureCanvas,
    prepare(w, h) {
      if (w * h > MAX_PIXELS) {
        const canvas = makeCanvas()
        canvas.width = w
        canvas.height = h
        return { canvas, ctx: canvas.getContext('2d'), temporary: true }
      }

      const canvas = measureCanvas()
      const growW = Math.max(canvas.width, w)
      const growH = Math.max(canvas.height, h)
      // A wide one-line cue followed by a tall narrow cue can combine into a
      // much bigger surface than either picture needs.
      const fits = growW * growH <= MAX_PIXELS
      const width = fits ? growW : w
      const height = fits ? growH : h
      // Shrink before growing. Setting the wider dimension while the old
      // taller one is still in place would briefly allocate a backing store
      // over the cap (a 400x839 canvas resized width-first to 1406x100 peaks
      // at 1406x839). With reductions applied first, every intermediate size
      // stays within the larger of the old and new pictures, both under the cap.
      if (height < canvas.height) canvas.height = height
      if (width < canvas.width) canvas.width = width
      if (canvas.width !== width) canvas.width = width
      if (canvas.height !== height) canvas.height = height

      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, w, h)
      return { canvas, ctx, temporary: false }
    },
    dispose() {
      if (scratch) scratch.width = scratch.height = 0
      scratch = null
    },
  }
}

// The current picture must still be readable if an upload is evicted and retried.
// Never keep more than one bounded picture for that purpose.
export function retainSubtitlePixels(pixels, allowReload) {
  let current = pixels
  const keepAfterUpload = allowReload && current.width * current.height <= MAX_PIXELS
  const release = () => { current = null }
  return {
    read: () => current,
    loaded: () => { if (!keepAfterUpload) release() },
    release,
  }
}
