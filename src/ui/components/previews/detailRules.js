// What the details preview hands the page it draws: which of the sample titles, changed how, and the
// settings with the focused row's effect made visible on it. Pure, so detailRules.check.mjs can test it.
import $L from '../../../services/i18n.js'
import { ordered, DETAIL_BUTTONS, DETAIL_ORDER_KEY } from '../../../utils/buttonLayout.js'
import { distinctOriginalTitle } from '../../../utils/originalTitle.js'
import { SAMPLE_USER_DATA } from './sampleRatings.js'

// The type each description switch hides the description on.
const DESCRIPTION_TYPES = {
  hideDetailsMediaDescriptionMovie: 'Movie',
  hideDetailsMediaDescriptionShow: 'Series',
  hideDetailsMediaDescriptionSeason: 'Season',
  hideDetailsMediaDescriptionEpisode: 'Episode',
  hideDetailsMediaDescriptionBoxSet: 'BoxSet',
}

// The sample title the page opens. A film has the most to show, a description switch takes a title of
// its own type and Show Original Title one with another name, and when none fits the first stands in.
export const detailSample = (items, focusKey) => {
  const type = DESCRIPTION_TYPES[focusKey] || 'Movie'
  const fits = focusKey === 'detailOriginalTitleMode' ? (item) => Boolean(distinctOriginalTitle(item.title, item.originalTitle)) : (item) => item.type === type
  return items.find(fits) || items.find((item) => item.type === 'Movie') || items[0] || null
}

// The title's record with a score of the viewer's own, and a second name while the setting that shows
// one has focus.
export const sampleRecord = (record, focusKey) => {
  const renamed = focusKey === 'detailOriginalTitleMode' && !distinctOriginalTitle(record.Name, record.OriginalTitle)
  return { ...record, UserData: { ...record.UserData, ...SAMPLE_USER_DATA }, OriginalTitle: renamed ? $L('Original') : record.OriginalTitle }
}

// [s] for the page in [variant] ('layout' is the theme's own). The rating button leads the row while
// one of its settings has focus, since most styles fold it behind More, and a description switch hides
// the sample's description whatever its type.
export const detailPrefs = (s, variant, focusKey) => {
  const out = variant === 'layout' ? { ...s } : { ...s, detailScreenStyle: variant, themeScreenLayouts: false }
  if (focusKey === 'personalRatingStyle' || focusKey === 'personalRatingIntervals') {
    out[DETAIL_ORDER_KEY] = ['personalRating'].concat(ordered(DETAIL_BUTTONS, s[DETAIL_ORDER_KEY]).map((button) => button.id).filter((id) => id !== 'personalRating'))
  }
  if (DESCRIPTION_TYPES[focusKey]) Object.keys(DESCRIPTION_TYPES).forEach((key) => (out[key] = s[focusKey]))
  return out
}
