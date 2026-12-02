import { getRenderer } from '@solidtv/solid'
import { isVega } from '../../../platform.js'
import { shellImageSrc } from '../../../utils/shellImage.js'
import { scaleTile } from '../../../utils/trickplaySheets.js'

// The trickplay sprite sheets already downloaded, so a scrub's next sheets are in the browser's cache by the time a
// tile is cut from them. The last 64 are remembered.
const SHEET_MEMORY = 64
const loaded = []
const pending = {}

export const whenSheetLoaded = (url) => {
  if (!url || loaded.indexOf(url) >= 0 || pending[url]) return
  const image = (pending[url] = new Image())
  image.onload = () => {
    delete pending[url]
    if (loaded.length >= SHEET_MEMORY) loaded.shift()
    loaded.push(url)
  }
  image.onerror = () => {
    delete pending[url]
  }
  image.src = url
}

// Fire TV's WebView decodes a JPEG past about 3 megapixels smaller (a 3000x1344 sheet comes out 2625x1176), and its crops
// count in those pixels. So there a sheet is measured before a tile is cut from it. By address, the share of its size
// each sheet decodes at.
const scales = {}

const measuring = {}
const measureSheet = (url, tile) =>
  (measuring[url] ||= Promise.resolve(shellImageSrc(url) || url).then(
    (src) =>
      new Promise((resolve, reject) => {
        const image = new Image()
        // The renderer reads it with CORS, so the cached copy has to be one it can use.
        image.crossOrigin = 'anonymous'
        image.onload = () => {
          const scale = image.naturalWidth / tile.sheetWidth
          scales[url] = scale > 0 && scale < 1 ? scale : 1
          resolve()
        }
        image.onerror = reject
        image.src = src
      })
  ).finally(() => {
    delete measuring[url]
  }))

// A Plex frame is a picture of its own, too small to shrink.
const isMeasured = (url, tile) => !isVega() || scales[url] > 0 || tile.sheetWidth === tile.width

export const tileCrop = (url, tile) => scaleTile(tile, scales[url] || 1)

// A tile goes to the GPU as its own crop of its sheet, 320x180 rather than the 3200x1800 sheet, and a preview tile
// only switches to it once it's up, so it never shows an empty box. The crop rides in the address's fragment, since
// the renderer reloads a picture only when its src changes.
export const tileSrc = (url, tile) => `${url}#${tile.x},${tile.y}`

const tileTexture = (url, tile) => {
  const crop = tileCrop(url, tile)
  return getRenderer().stage.txManager.createTexture('ImageTexture', { src: tileSrc(url, tile), sx: crop.x, sy: crop.y, sw: crop.width, sh: crop.height })
}

const waiting = {}
// The tiles last put up. Past these many, the oldest ones no node shows go again, so a long scrub holds a few MB,
// not a tile per step. One still shown, or too new for the renderer to free, waits for the next tile.
const TILE_MEMORY = 24
const recent = []
const remember = (tex) => {
  const at = recent.indexOf(tex)
  if (at >= 0) recent.splice(at, 1)
  recent.push(tex)
  for (let i = 0; recent.length > TILE_MEMORY && i < recent.length; ) {
    const old = recent[i]
    if (old.attached === 0 && old.canBeCleanedUp()) {
      recent.splice(i, 1)
      getRenderer().stage.txMemManager.freeTexture(old)
    } else i++
  }
}

export const isTileLoaded = (url, tile) => isMeasured(url, tile) && tileTexture(url, tile).state === 'loaded'

export const whenTileLoaded = (url, tile, done) => {
  const key = tileSrc(url, tile)
  if (waiting[key]) return
  if (!isMeasured(url, tile)) {
    waiting[key] = true
    const settle = () => {
      delete waiting[key]
    }
    measureSheet(url, tile).then(() => {
      settle()
      whenTileLoaded(url, tile, done)
    }, settle)
    return
  }
  const tex = tileTexture(url, tile)
  waiting[key] = true
  const settle = (ok) => () => {
    delete waiting[key]
    tex.off('loaded', onLoaded)
    tex.off('failed', onFailed)
    if (!ok) return
    remember(tex)
    done()
  }
  const onLoaded = settle(true)
  const onFailed = settle(false)
  tex.on('loaded', onLoaded)
  tex.on('failed', onFailed)
  if (tex.state !== 'loading') getRenderer().stage.txManager.loadTexture(tex)
}
