// Upper and lower case for text with accents. Roku's Hermes gives back the whole string untouched when any
// letter in it isn't ASCII: 'Pokémon'.toUpperCase() is 'Pokémon' and 'ÉLITE'.toLowerCase() is 'ÉLITE'. That
// breaks every search that ignores case, and headings set in capitals. The table covers Latin, Greek
// and Cyrillic.

// Each row is a first and last capital, how far its small letter is, and the step to the next capital.
const ROWS = [
  [0xc0, 0xd6, 32, 1],
  [0xd8, 0xde, 32, 1],
  [0x100, 0x12e, 1, 2],
  [0x132, 0x136, 1, 2],
  [0x139, 0x147, 1, 2],
  [0x14a, 0x176, 1, 2],
  [0x179, 0x17d, 1, 2],
  [0x1cd, 0x1db, 1, 2],
  [0x1f8, 0x21e, 1, 2],
  [0x391, 0x3a1, 32, 1],
  [0x3a3, 0x3ab, 32, 1],
  [0x400, 0x40f, 80, 1],
  [0x410, 0x42f, 32, 1],
  [0x460, 0x480, 1, 2],
  [0x48a, 0x4be, 1, 2],
  [0x4c1, 0x4cd, 1, 2],
  [0x4d0, 0x52e, 1, 2],
  [0x1e00, 0x1e94, 1, 2],
  [0x1ea0, 0x1efe, 1, 2],
]
const PAIRS = 'ŸÿƏəƠơƯưΆάΈέΉήΊίΌόΎύΏώӀӏ'

const lower = {}
const upper = {}
const build = () => {
  const add = (capital, small) => {
    lower[capital] = small
    upper[small] = capital
  }
  for (const [first, last, distance, step] of ROWS) {
    for (let c = first; c <= last; c += step) add(String.fromCharCode(c), String.fromCharCode(c + distance))
  }
  for (let i = 0; i < PAIRS.length; i += 2) add(PAIRS[i], PAIRS[i + 1])
  // The ones that don't come in pairs.
  lower['İ'] = 'i\u0307'
  lower['ẞ'] = 'ß'
  upper['ß'] = 'SS'
  upper['ı'] = 'I'
  upper['ſ'] = 'S'
  upper['ς'] = 'Σ'
}

const cased = (native, table) =>
  function () {
    const text = String(this)
    if (!/[^\x00-\x7f]/.test(text)) return native.call(text)
    if (!upper['ß']) build()
    return text.replace(/[\x00-\x7f]+|[^\x00-\x7f]/g, (part) => (part < '\x80' ? native.call(part) : table[part] || part))
  }

/** Puts them on String, unless the engine does it itself. */
export const patchCase = (proto = String.prototype, works = 'É'.toLowerCase() === 'é') => {
  if (works) return
  proto.toLowerCase = proto.toLocaleLowerCase = cased(String.prototype.toLowerCase, lower)
  proto.toUpperCase = proto.toLocaleUpperCase = cased(String.prototype.toUpperCase, upper)
}
