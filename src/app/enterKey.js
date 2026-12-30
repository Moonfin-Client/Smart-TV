// Tracks physical Enter holds for modals that open on OK. Chrome 38 doesn't flag repeats, so a
// keydown while the key is already down is a repeat until a key-up arrives. A pause longer than
// any initial repeat delay lets the state recover when webOS loses the key-up.
export const ENTER_REPEAT_DELAY_MS = 1000

export const createEnterKey = (now = () => Date.now()) => {
  let held = false
  let at = 0
  let repeat = false
  return {
    down(e) {
      const t = now()
      repeat = Boolean(e && e.repeat) || (held && t - at <= ENTER_REPEAT_DELAY_MS)
      held = true
      at = t
    },
    up() {
      held = false
      repeat = false
    },
    synthetic() {
      repeat = false
    },
    reset() {
      held = false
      at = 0
      repeat = false
    },
    isHeld: () => held,
    isRepeat: () => repeat,
  }
}

export const enterKey = createEnterKey()
