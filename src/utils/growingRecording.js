import { parseServerDate } from './serverDate.js'

const growing = (item) => !!item && item.Type === 'Recording' && item.Status === 'InProgress'

// How long a growing recording will run, in seconds, from when it began to its program's end. 0 for anything else,
// which knows its own length.
export const growingLength = (item) => {
  if (!growing(item)) return 0
  const end = parseServerDate(item.EndDate)
  const from = parseServerDate(item.DateCreated) || parseServerDate(item.StartDate)
  return end && from && end > from ? (end - from) / 1000 : 0
}

// Emby serves a recording it's still writing without byte ranges, so the file can't seek. Its recording buffer as HLS
// starts at the beginning and grows as it records, for the codecs an HLS player takes.
export const growingEmbyRecordingHls = (item, mediaSource, serverType) => {
  if (serverType !== 'emby' || !growing(item)) return false
  const streams = (mediaSource && mediaSource.MediaStreams) || []
  const codec = (x) => String(x.Codec || '').toLowerCase()
  const video = streams.filter((x) => x.Type === 'Video')
  return video.length > 0 && video.every((x) => codec(x) === 'h264') &&
    streams.filter((x) => x.Type === 'Audio').every((x) => ['aac', 'ac3', 'eac3', 'mp3'].indexOf(codec(x)) >= 0)
}
