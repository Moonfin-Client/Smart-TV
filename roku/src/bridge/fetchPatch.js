// Two gaps in the device's fetch. text() decodes the body as Windows-1252, so UTF-8 text comes out
// garbled ("80’s" as "80â€™s"). And Headers has keys() and get() but no forEach or entries, which
// SolidTV's settings sync and Seerr code iterate with. Each response gets both fixed.
const CHUNK = 8192

// A character past ASCII, as its lead byte and the bytes after it.
const WIDE = /[\xc2-\xdf][\x80-\xbf]|[\xe0-\xef][\x80-\xbf]{2}|[\xf0-\xf3][\x80-\xbf]{3}|\xf4[\x80-\x8f][\x80-\xbf]{2}/g
const joined = (m) => {
  let c = m.charCodeAt(0) & (m.length === 2 ? 31 : m.length === 3 ? 15 : 7)
  for (let i = 1; i < m.length; i++) c = (c << 6) | (m.charCodeAt(i) & 63)
  return String.fromCodePoint(c)
}

// Home reads over 1.5 MB of JSON as it opens, and a loop over the bytes takes 2 seconds for each
// megabyte on the device. So the engine's own calls make a string of one character per byte, and
// only the characters past ASCII are put together here.
export const utf8 = (bytes) => {
  let out = ''
  for (let i = 0; i < bytes.length; i += CHUNK) out += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK))
  return /[\x80-\xff]/.test(out) ? out.replace(WIDE, joined) : out
}

const iterable = (headers) => {
  if (!headers || typeof headers.forEach === 'function') return headers
  const pairs = () => headers.keys().map((k) => [k, headers.get(k)])
  const add = {
    forEach: (fn, thisArg) => pairs().forEach(([k, v]) => fn.call(thisArg, v, k, headers)),
    entries: () => pairs()[Symbol.iterator](),
  }
  try {
    Object.assign(headers, add)
    if (typeof headers.forEach === 'function') return headers
  } catch {}
  return Object.assign(Object.create(headers), add, { get: (k) => headers.get(k), has: (k) => headers.has(k), keys: () => headers.keys() })
}

const fixed = (res) => {
  const headers = iterable(res.headers)
  const text = () => res.arrayBuffer().then((buf) => utf8(new Uint8Array(buf)))
  const json = () => text().then((t) => JSON.parse(t))
  try {
    Object.assign(res, { text, json })
    if (headers !== res.headers) Object.defineProperty(res, 'headers', { value: headers })
    if (res.text === text) return res
  } catch {}
  return {
    status: res.status,
    statusText: res.statusText,
    ok: res.ok,
    url: res.url,
    redirected: res.redirected,
    type: res.type,
    headers,
    text,
    json,
    arrayBuffer: () => res.arrayBuffer(),
    blob: () => res.blob(),
  }
}

export const patchFetch = () => {
  const nativeFetch = globalThis.fetch
  if (typeof nativeFetch !== 'function' || nativeFetch.patched) return
  const patched = (...args) => nativeFetch(...args).then(fixed)
  patched.patched = true
  globalThis.fetch = patched
}
