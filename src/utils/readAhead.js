// A read sent before the code that needs it runs, so launch can ask for everything at once. The first
// caller of the key within KEEP_MS takes it over, and everyone else reads again.
const KEEP_MS = 10000
const ahead = new Map()

export const readAhead = (key, read, now = Date.now) => {
  const promise = read()
  promise.catch(() => {})
  ahead.set(key, { promise, at: now() })
}

// A read sent ahead that failed is tried again.
export const takeAhead = (key, read, now = Date.now) => {
  const sent = ahead.get(key)
  ahead.delete(key)
  return sent && now() - sent.at < KEEP_MS ? sent.promise.catch(() => read()) : read()
}
