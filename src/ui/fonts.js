// Every face the app draws in: SDF (MSDF) faces for Latin text and canvas ('web') twins of the same
// files for anything their atlas lacks (ui/text.js picks). Names are the family names text props
// use (fontFamily="roboto-medium"). `font` marks an atlas only a theme's font of that name uses.
import { assetUrl } from '../utils/assetUrl.js'
export const FONTS = [
  { family: 'roboto', type: 'msdf', file: 'fonts/Roboto-Regular.ttf' },
  { family: 'roboto-medium', type: 'msdf', file: 'fonts/Roboto-Medium.ttf' },
  { family: 'roboto-bold', type: 'msdf', file: 'fonts/Roboto-Bold.ttf' },
  { family: 'roboto-web', type: 'web', file: 'fonts/Roboto-Regular.ttf' },
  { family: 'roboto-medium-web', type: 'web', file: 'fonts/Roboto-Medium.ttf' },
  { family: 'roboto-bold-web', type: 'web', file: 'fonts/Roboto-Bold.ttf' },
  // The MakD media bar's faces, Archivo Narrow cut from its variable font. They're the ArchivoNarrow
  // theme font too. `lazy` ones load when text first uses them, since these five took about 0.8 s of a
  // webOS 3 launch that draws none of them.
  { family: 'archivo-narrow', type: 'msdf', file: 'fonts/ArchivoNarrow-Regular.ttf', lazy: true },
  { family: 'archivo-narrow-medium', type: 'msdf', file: 'fonts/ArchivoNarrow-Medium.ttf', lazy: true },
  { family: 'archivo-narrow-semibold', type: 'msdf', file: 'fonts/ArchivoNarrow-SemiBold.ttf', lazy: true },
  { family: 'archivo-narrow-bold', type: 'msdf', file: 'fonts/ArchivoNarrow-Bold.ttf', lazy: true },
  { family: 'noto-sans', type: 'msdf', file: 'fonts/NotoSans-Regular.ttf', lazy: true },
  { family: 'archivo-narrow-web', type: 'web', file: 'fonts/ArchivoNarrow-Regular.ttf' },
  { family: 'archivo-narrow-medium-web', type: 'web', file: 'fonts/ArchivoNarrow-Medium.ttf' },
  { family: 'archivo-narrow-semibold-web', type: 'web', file: 'fonts/ArchivoNarrow-SemiBold.ttf' },
  { family: 'archivo-narrow-bold-web', type: 'web', file: 'fonts/ArchivoNarrow-Bold.ttf' },
  { family: 'noto-sans-web', type: 'web', file: 'fonts/NotoSans-Regular.ttf' },
  // The theme fonts by their SCHEMA.md names: NeonPulseBody (Rajdhani), NeonPulseDisplay (Orbitron)
  // and EightBitHero (Press Start 2P).
  { family: 'neon-body', type: 'msdf', file: 'fonts/Rajdhani-Regular.ttf', font: 'NeonPulseBody' },
  { family: 'neon-body-bold', type: 'msdf', file: 'fonts/Rajdhani-Bold.ttf', font: 'NeonPulseBody' },
  { family: 'neon-display', type: 'msdf', file: 'fonts/Orbitron-Regular.ttf', font: 'NeonPulseDisplay' },
  { family: 'neon-display-bold', type: 'msdf', file: 'fonts/Orbitron-Bold.ttf', font: 'NeonPulseDisplay' },
  { family: 'eightbit', type: 'msdf', file: 'fonts/PressStart2P-Regular.ttf', font: 'EightBitHero' },
  // Their canvas twins, for text their atlases can't cover (ui/text.js picks).
  { family: 'neon-body-web', type: 'web', file: 'fonts/Rajdhani-Regular.ttf' },
  { family: 'neon-body-bold-web', type: 'web', file: 'fonts/Rajdhani-Bold.ttf' },
  { family: 'neon-display-web', type: 'web', file: 'fonts/Orbitron-Regular.ttf' },
  { family: 'neon-display-bold-web', type: 'web', file: 'fonts/Orbitron-Bold.ttf' },
  { family: 'eightbit-web', type: 'web', file: 'fonts/PressStart2P-Regular.ttf' },
  // Reading Room's serif headings.
  { family: 'literata-web', type: 'web', file: 'fonts/Literata-SemiBold.woff' },
  // The modifier letters channel names use ("ᴴᴰ", "ᴸᶦᵍᵃ"), cut from Noto Sans Regular. webOS 3's only
  // face with them is a serif, so canvas text takes them from here first (scripts/patch-renderer.mjs).
  { family: 'moonfin-marks', type: 'web', file: 'fonts/MoonfinMarks.otf', webos: true },
]

// A face as @solidtv/solid's loadFonts() takes it. An MSDF face loads the atlas scripts/fonts.mjs
// wrote next to its TTF.
const forRenderer = (f) =>
  f.type === 'msdf'
    ? { type: 'msdf', fontFamily: f.family, atlasUrl: assetUrl(f.file.replace(/\.ttf$/, '.msdf.webp')), atlasDataUrl: assetUrl(f.file.replace(/\.ttf$/, '.msdf.json')) }
    : { fontFamily: f.family, fontUrl: assetUrl(f.file) }
const themeAtlas = (f) => f.type === 'msdf' && !!f.font

// What launch loads. The theme atlases are 10 MB of the 27 MB of textures the atlases take, so each
// waits until the active theme sets text in its font (themeFonts).
export const rendererFonts = (webos) => FONTS.filter((f) => !themeAtlas(f) && !f.lazy && (!f.webos || webos)).map(forRenderer)

// Finds a family's atlas, for the renderer to load when text first uses it.
export const fontOnDemand = (family) => {
  const f = FONTS.find((x) => x.type === 'msdf' && x.family === family)
  return f ? forRenderer(f) : null
}

export const themeFonts = (name) => FONTS.filter((f) => themeAtlas(f) && f.font === name).map(forRenderer)
