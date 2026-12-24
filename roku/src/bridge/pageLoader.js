// Runs on the device, ahead of the app. `made` holds the modules the first screen needs as functions,
// and `texts` the rest as source, compiled when a page behind an import() is first loaded. `deps` lists
// for each of those the modules that run before it, then the ones it only reaches once it's in use. A
// page is ready when the first kind have run, and the second kind follow in the background, while no other
// page is loading. They run a few at a time, so a key press waits for one module at most and never for a
// whole page.
export const pageLoader = (made, texts, deps) => {
  const TURN_MS = 8
  const mods = {}
  const need = (id) => {
    if (mods[id]) return mods[id].exports
    if (texts[id]) {
      made[id] = (0, eval)('(' + texts[id] + ')\n//# sourceURL=' + id)
      texts[id] = null
    }
    const m = (mods[id] = { exports: {} })
    try {
      made[id](m.exports, need, m)
    } catch (e) {
      mods[id] = null
      throw e
    }
    made[id] = null
    return m.exports
  }
  let loading = 0
  let queued = false
  const later = []
  const runLater = () => {
    if (queued || loading) return
    while (later.length && mods[later[0]]) later.shift()
    if (!later.length) return
    queued = true
    setTimeout(() => {
      queued = false
      if (loading) return
      // One that fails here fails again where it's used, which is where it matters.
      try {
        need(later.shift())
      } catch {}
      runLater()
    }, 0)
  }
  const load = (id) => {
    if (mods[id]) return Promise.resolve(mods[id].exports)
    // Every module the page still needs, each after the ones it imports, which is the order they run in.
    const missing = (all) => {
      const todo = []
      const seen = {}
      const walk = (x) => {
        if (seen[x]) return
        seen[x] = true
        const [before, inUse] = deps[x] || [[], []]
        before.forEach(walk)
        if (all) inUse.forEach(walk)
        if (!mods[x]) todo.push(x)
      }
      walk(id)
      return todo
    }
    loading++
    const finish = () => {
      loading--
      runLater()
    }
    return new Promise((resolve, reject) => {
      const todo = missing(false)
      let next = 0
      const step = () => {
        try {
          const until = Date.now() + TURN_MS
          while (next < todo.length && Date.now() < until) need(todo[next++])
          if (next < todo.length) return setTimeout(step, 0)
          resolve(need(id))
          later.push(...missing(true))
        } catch (e) {
          reject(e)
        }
        finish()
      }
      setTimeout(step, 0)
    })
  }
  return { need, load }
}
