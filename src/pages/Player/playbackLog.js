// The fields a diagnostic report needs to say why a stream played the way it did. Each one is copied field by field,
// since a subtitle's delivery url carries the access token.

export const describeVideoStream = (source) => {
  const v = ((source && source.MediaStreams) || []).find((x) => x.Type === 'Video')
  if (!v) return null
  return {
    codec: v.Codec,
    profile: v.Profile,
    level: v.Level,
    bitDepth: v.BitDepth,
    videoRange: v.VideoRange,
    videoRangeType: v.VideoRangeType,
    dvProfile: v.DvProfile,
    dvLevel: v.DvLevel,
    dvBlSignalCompatibilityId: v.DvBlSignalCompatibilityId,
    width: v.Width,
    height: v.Height,
    bitRate: v.BitRate,
  }
}

export const describeVideoSupport = (caps) =>
  caps ? { hdr10: caps.hdr10, hdr10Plus: caps.hdr10Plus, hlg: caps.hlg, dolbyVision: caps.dolbyVision, uhd: caps.uhd, uhd8K: caps.uhd8K } : null

export const describeAudioStream = (s) => ({
  index: s.index,
  codec: s.codec,
  profile: s.profile,
  channels: s.channels,
  channelLayout: s.channelLayout,
  language: s.language,
  isDefault: s.isDefault,
})

export const describeSubtitleStream = (s) =>
  s
    ? {
        index: s.index,
        codec: s.codec,
        language: s.language,
        isExternal: s.isExternal,
        deliveryMethod: s.deliveryMethod,
        isTextBased: s.isTextBased,
        isImageBased: s.isImageBased,
        isAss: s.isAss,
        isBurnIn: s.isBurnIn,
        isEmbeddedNative: s.isEmbeddedNative,
        isForced: s.isForced,
        isDefault: s.isDefault,
      }
    : null

export const describeAvplayTracks = (tracks, type) =>
  (tracks || []).filter((t) => t.type === type).map((t) => ({ index: t.index, extra: t.extra_info }))
