// Classic's action row: Resume and Play lead, the rest follow in the viewer's Action Buttons order
// with what they hid left out, and Action Buttons on Screen folds the overflow behind More. Ids are
// the ones Details' runAction takes.
import $L from '../../../services/i18n.js'
import { applyButtonLimit, countSplit } from '../../../utils/buttonLayout.js'
import { arrangedButtons } from '../modern/actions.js'

const trackName = (stream, i) => stream.DisplayTitle || stream.Language || `${$L('Track')} ${i + 1}`

// `p` is Details' actionInput, `tracks` the version, audio and subtitle on show.
export const classicActions = (p, tracks) => {
  const it = p.item
  const t = it.Type
  const ud = it.UserData || {}
  const isBook = t === 'Book'
  const ms = (it.MediaSources || [])[tracks.version] || (it.MediaSources || [])[0]
  const streams = (ms && ms.MediaStreams) || []
  const audios = streams.filter((x) => x.Type === 'Audio')
  const subs = streams.filter((x) => x.Type === 'Subtitle')
  const audio = audios[tracks.audio]
  const sub = tracks.subtitle >= 0 ? subs[tracks.subtitle] : null
  // Classic keeps Go to Series on a book series' own page.
  const look = {
    version: { detail: (ms && ms.Name) || `${$L('Version')} ${tracks.version + 1}` },
    audio: { detail: audio ? trackName(audio, tracks.audio) : '' },
    subtitles: { detail: sub ? trackName(sub, tracks.subtitle) : $L('Off') },
    watched: { state: ud.Played ? 'watched' : '' },
    favorite: { state: ud.IsFavorite ? 'favorited' : '' },
  }
  // The same buttons as every other style, with each picker's setting and the marks Classic colors. It has no Change Artwork.
  const rest = arrangedButtons({ ...p, bookSeriesItem: null, canChangeArtwork: false }).map((b) => (look[b.id] ? { ...b, ...look[b.id] } : b))
  const s = p.settings

  const hasPosition = Boolean(ud.PlaybackPositionTicks > 0)
  const showsResume = !p.seerrOnly && !isBook && hasPosition
  const showsPlay = !p.seerrOnly && (isBook ? p.isReadableBook : true)
  const lead = []
  const long = Boolean(p.offersStreamOptions)
  if (showsResume) lead.push({ id: 'resume', glyph: true, label: $L('Resume'), detail: p.resumeTimeText, long })
  if (showsPlay) {
    lead.push(isBook
      ? { id: 'play', icon: 'book', label: $L('Read') }
      : hasPosition ? { id: 'play', icon: 'restart', label: $L('Restart'), long } : { id: 'play', glyph: true, label: $L('Play'), long })
  }

  const prefLimit = s.detailButtonsMaxVisible == null ? 0 : s.detailButtonsMaxVisible
  const split = countSplit({ totalButtons: lead.length + rest.length, ...applyButtonLimit(prefLimit, { maxVisible: 0, overflowAsMenu: undefined, countCapped: false }) })
  if (!split.needsOverflow) return { buttons: lead.concat(rest), behind: [], scroll: prefLimit === -1 }
  const keep = Math.max(0, split.visibleCount - lead.length)
  return { buttons: lead.concat(rest.slice(0, keep), [{ id: 'more', icon: 'admin', label: $L('More') }]), behind: rest.slice(keep), scroll: prefLimit === -1 }
}
