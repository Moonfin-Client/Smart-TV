// Text in the order a reader expects it. Roku's Hermes has no Intl, and its localeCompare goes by character
// code, which puts "banana" after "Zebra" and "Élite" after both. This is the order Intl gives for
// English: marks, then digits, then letters whatever their case or accent, which only break a tie.
// Only Latin letters are in the table. Other alphabets go by their code after Z, which is their own
// order but for case and accents. Their letters go in ACCENTED if a list needs them.
const MARKS = " _-\u2013\u2014,;:!¡?¿.·'\"«»()[]{}§¶@*/\\&#%•`^°©®+±÷×<=>|~¢$£¥€"
const LETTERS = 'abcdefghijklmnopqrstuvwxyz'
const ACCENTED = {
  a: 'ÀÁÂÃÄÅàáâãäåĀāĂăĄąẠạẢảẤấẦầẨẩẪẫẬậẮắẰằẲẳẴẵẶặ',
  ae: 'Ææ',
  c: 'ÇçĆćĈĉĊċČč',
  d: 'ÐðĎďĐđ',
  e: 'ÈÉÊËèéêëĒēĔĕĖėĘęĚěẸẹẺẻẼẽẾếỀềỂểỄễỆệ',
  g: 'ĜĝĞğĠġĢģ',
  h: 'ĤĥĦħ',
  i: 'ÌÍÎÏìíîïĨĩĪīĬĭĮįİıỈỉỊị',
  ij: 'Ĳĳ',
  j: 'Ĵĵ',
  k: 'Ķķ',
  l: 'ĹĺĻļĽľĿŀŁł',
  n: 'ÑñŃńŅņŇňŊŋ',
  o: 'ÒÓÔÕÖØòóôõöøŌōŎŏŐőƠơỌọỎỏỐốỒồỔổỖỗỘộỚớỜờỞởỠỡỢợ',
  oe: 'Œœ',
  r: 'ŔŕŖŗŘř',
  s: 'ŚśŜŝŞşŠšſȘș',
  ss: 'ßẞ',
  t: 'ŢţŤťŦŧȚț',
  u: 'ÙÚÛÜùúûüŨũŪūŬŭŮůŰűŲųƯưỤụỦủỨứỪừỬửỮữỰự',
  w: 'Ŵŵ',
  y: 'ÝýÿŶŷŸỲỳỴỵỶỷỸỹ',
  z: 'ŹźŻżŽž',
}

// By character code: the ASCII ones in an array, since nearly every name is only those, and the rest apart.
let ascii = null
let others = null
let plain = null
const build = () => {
  ascii = []
  others = {}
  plain = {}
  const order = MARKS + '0123456789' + LETTERS
  for (let i = 0; i < 127; i++) ascii.push(0)
  for (let i = 0; i < order.length; i++) {
    const code = order.charCodeAt(i)
    if (code < 127) ascii[code] = i + 1
    else others[code] = i + 1
  }
  for (let i = 65; i <= 90; i++) ascii[i] = ascii[i + 32]
  for (const base in ACCENTED) for (const c of ACCENTED[base]) plain[c] = base
  for (const c of '‘’') plain[c] = "'"
  for (const c of '“”') plain[c] = '"'
  plain['…'] = '...'
  plain['™'] = 'tm'
}
const weightOf = (code) => (code < 127 ? ascii[code] : others[code] || 1000 + code)
// Accents that come as their own character after the letter go, and what isn't in the table stays as it is.
const fold = (s) => s.replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, (c) => plain[c] || c)

// By letter alone, and 0 when only case or accents differ. Folding is slow on a Roku, so it waits until two
// names differ at a character it could change.
const compareLetters = (a, b, folded) => {
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) {
    const p = a.charCodeAt(i)
    const q = b.charCodeAt(i)
    if (p === q) continue
    if (!folded && (p > 126 || q > 126)) return compareLetters(fold(a), fold(b), true)
    const d = weightOf(p) - weightOf(q)
    if (d) return d < 0 ? -1 : 1
  }
  if (a.length === b.length) return 0
  if (!folded && (a.length > n ? a : b).charCodeAt(n) > 126) return compareLetters(fold(a), fold(b), true)
  return a.length < b.length ? -1 : 1
}

/** What `a.localeCompare(b, 'en')` gives, and with {sensitivity: 'base'}, 0 when only case or accents differ. */
export const compareText = (a, b, options) => {
  if (a === b) return 0
  if (!ascii) build()
  const d = compareLetters(a, b, false)
  if (d || (options && options.sensitivity === 'base')) return d
  // The same letters. The one without an accent comes first, then the one in lower case.
  const m = Math.min(a.length, b.length)
  for (let i = 0; i < m; i++) {
    const p = a.charCodeAt(i) < 127
    if (p !== b.charCodeAt(i) < 127) return p ? -1 : 1
  }
  for (let i = 0; i < m; i++) {
    const p = a.charCodeAt(i)
    const q = b.charCodeAt(i)
    if (p !== q) return p > q === p < 127 ? -1 : 1
  }
  return a.length < b.length ? -1 : 1
}

/** Puts it on String, unless the engine has Intl and so its own. */
export const patchCompare = (proto = String.prototype, hasIntl = typeof Intl !== 'undefined') => {
  if (hasIntl) return
  proto.localeCompare = function (other, _locale, options) {
    return compareText(String(this), String(other), options)
  }
}
