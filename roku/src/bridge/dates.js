// Dates, times and numbers as text. Roku's Hermes has no Intl, its Date answers every toLocale call
// with "dateFormat not implemented", and its numbers come without their commas. The Roku build leaves
// the translations out, so the app's text is English whatever language is set, and so are these, in
// the order American English puts them.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const two = (n) => String(n).padStart(2, '0')
const digits = (n, style) => (style === '2-digit' ? two(n % 100) : String(n))
const name = (list, i, style) => (style === 'long' ? list[i] : list[i].slice(0, 3))

/** What `date.toLocaleDateString('en-US', options)` gives, for the weekday, month, day and year options. */
export const dateText = (date, options) => {
  if (isNaN(date)) return 'Invalid Date'
  const o = options || {}
  const utc = o.timeZone === 'UTC'
  const [year, month, day, weekday] = utc
    ? [date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), date.getUTCDay()]
    : [date.getFullYear(), date.getMonth(), date.getDate(), date.getDay()]
  const numeric = !o.weekday && !o.month && !o.day && !o.year
  const want = numeric ? { month: 'numeric', day: 'numeric', year: 'numeric' } : o
  const w = want.weekday && name(DAYS, weekday, want.weekday)
  const d = want.day && digits(day, want.day)
  const y = want.year && digits(year, want.year)
  if (want.month === 'numeric' || want.month === '2-digit') {
    return [w, [digits(month + 1, want.month), d, y].filter(Boolean).join('/')].filter(Boolean).join(', ')
  }
  const m = want.month && name(MONTHS, month, want.month)
  const monthDay = [m, d].filter(Boolean).join(' ')
  // The year takes a comma only after a day.
  const rest = d && y ? `${monthDay}, ${y}` : [monthDay, y].filter(Boolean).join(' ')
  return [w, rest].filter(Boolean).join(', ')
}

/** What `date.toLocaleTimeString('en-US', options)` gives, with seconds unless only hours and minutes are asked for. */
export const timeText = (date, options) => {
  if (isNaN(date)) return 'Invalid Date'
  const o = options || {}
  const utc = o.timeZone === 'UTC'
  const [hours, minutes, seconds] = utc
    ? [date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds()]
    : [date.getHours(), date.getMinutes(), date.getSeconds()]
  const withSeconds = o.second || !(o.hour || o.minute)
  return `${digits(hours % 12 || 12, o.hour)}:${two(minutes)}${withSeconds ? `:${two(seconds)}` : ''} ${hours >= 12 ? 'PM' : 'AM'}`
}

/** What `value.toLocaleString('en-US')` gives. The app asks for no other options. */
export const numberText = (value) => {
  if (!isFinite(value)) return isNaN(value) ? 'NaN' : value < 0 ? '-∞' : '∞'
  const [whole, part] = String(Math.round(Math.abs(value) * 1000) / 1000).split('.')
  return `${value < 0 ? '-' : ''}${whole.replace(/\B(?=(\d{3})+$)/g, ',')}${part ? `.${part}` : ''}`
}

/** Puts them on Date and Number, unless the engine has Intl and so its own. */
export const patchLocaleText = (proto = Date.prototype, numbers = Number.prototype, hasIntl = typeof Intl !== 'undefined') => {
  if (hasIntl) return
  numbers.toLocaleString = function () {
    return numberText(Number(this))
  }
  proto.toLocaleDateString = function (_locale, options) {
    return dateText(this, options)
  }
  proto.toLocaleTimeString = function (_locale, options) {
    return timeText(this, options)
  }
  proto.toLocaleString = function () {
    return `${dateText(this)}, ${timeText(this)}`
  }
}
