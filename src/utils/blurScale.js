// Both backdrop blurs run 0 to 25. The pickers offer steps of 5 and the screens draw the nearest
// one, while a blur set elsewhere, like a theme's 12, is kept and synced as it is. 3.1 offered
// Classic's detail blur and the browsing blur as Off, Light, Medium, Strong and Heavy at 0 to 40, and
// halving those lands them on the same labels.
const OLD_STEPS = [10, 20, 30, 40]

export const snapBlur = (n) => Math.min(25, Math.max(0, Math.round(n / 5) * 5))

// The step a stored blur draws at, 20 when there's none.
export const blurStep = (v) => snapBlur(Number(v != null ? v : 20))

// A synced blur, a number or a string. Above 25 is a 3.1 TV's old scale.
export const blurFromServer = (v) => {
  const n = typeof v === 'string' ? Number.parseInt(v, 10) : v
  if (typeof n !== 'number' || !Number.isFinite(n)) return undefined
  return Math.min(25, Math.max(0, Math.round(n > 25 ? n / 2 : n)))
}

// Settings saved by 3.1, onto the new scale. A detail blur of 10 or 20 on another style was already
// an opacity on the new scale, so only Classic's (or a value only Classic offered) halves.
export const migrateBlurs = (s) => {
  const home = Number(s.backdropBlurHome)
  const detail = Number(s.backdropBlurDetail)
  const next = { ...s, blurScale: 25 }
  if (Number.isFinite(home)) next.backdropBlurHome = snapBlur(OLD_STEPS.includes(home) ? home / 2 : home)
  if (Number.isFinite(detail)) {
    const old = OLD_STEPS.includes(detail) && (s.detailScreenStyle === 'v1' || detail > 25)
    next.backdropBlurDetail = snapBlur(old ? detail / 2 : detail)
  }
  return next
}
