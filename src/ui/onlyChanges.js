import { createComputed, createSignal } from 'solid-js'

// A memo that only reaches its readers when its value changes. A plain one first marks everything
// below it as maybe changed, so one that holds a row or a card had each key press look over every
// binding of every card on screen, about 3,000 on Home. A memo reading this one can run once with the
// value from before, so it has to cope with that.
export const onlyChanges = (fn, equals) => {
  const [value, setValue] = createSignal(undefined, equals && { equals: (a, b) => a !== undefined && equals(a, b) })
  createComputed((last) => {
    const now = fn(last)
    setValue(() => now)
    return now
  })
  return value
}
