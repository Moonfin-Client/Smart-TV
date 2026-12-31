// The previews' fixed scores for every source the plugin sends, so the ratings draw without asking
// the server.
import { buildDisplayRatings } from '../../../services/mdblistApi.js'

const SAMPLE_SCORES = [
  { source: 'imdb', value: 7.8, score: 78 },
  { source: 'tmdb', score: 76 },
  { source: 'trakt', score: 81 },
  { source: 'tomatoes', score: 91 },
  { source: 'tomatoes_audience', score: 88 },
  { source: 'metacritic', score: 74 },
  { source: 'metacriticuser', score: 71 },
  { source: 'letterboxd', value: 3.9 },
  { source: 'rogerebert', value: 3.5 },
  { source: 'myanimelist', value: 8.1 },
]

export const SAMPLE_RATINGS = buildDisplayRatings(SAMPLE_SCORES, '')

// The viewer's own score on the sample, which a liked thumb also reads from. It sits between steps,
// so each Rating Intervals choice rounds it differently in the preview.
export const SAMPLE_USER_DATA = { Rating: 8.65 }
