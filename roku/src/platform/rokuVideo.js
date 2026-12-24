// The <video> element SolidTV's video engine drives, over SceneGraph's Video node. The node sits
// under the app's drawing and plays with its own interface off, so the app's player screen draws
// over it. play, pause and a currentTime write become the node's control and seek fields, and its
// state, position and duration come back as the element's events.
const FORMAT = {
  'application/x-mpegurl': 'hls',
  'application/vnd.apple.mpegurl': 'hls',
  'video/mp4': 'mp4',
  'video/quicktime': 'mp4',
  'video/x-matroska': 'mkv',
  'video/webm': 'mkv',
  'video/mp2t': 'ts',
}
const EXT = { m3u8: 'hls', mp4: 'mp4', m4v: 'mp4', mov: 'mp4', mkv: 'mkv', webm: 'mkv', ts: 'ts' }

export const streamFormat = (url, type) => {
  const byType = FORMAT[String(type || '').toLowerCase()]
  if (byType) return byType
  const path = String(url).split(/[?#]/)[0]
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase()
  if (EXT[ext]) return EXT[ext]
  // Jellyfin's transcodes end in master.m3u8 or main.m3u8, and its direct streams name a container.
  const container = /[?&]container=([a-z0-9]+)/i.exec(url)
  return (container && EXT[container[1].toLowerCase()]) || 'mp4'
}

// The start in a src's #t= fragment, in seconds, and the address without it.
export const splitStart = (src) => {
  const m = /#t=([\d.]+)/.exec(src)
  return { url: src.replace(/#t=[\d.]*$/, ''), start: m ? parseFloat(m[1]) || 0 : 0 }
}

// Roku can't decode AAC Main. A server calls some of it HE-AAC, which Roku can, so it only comes out as it
// plays. Jellyfin copies the same sound into its HLS too, whatever the device profile says, unless the
// address tells it not to. The streams it happened to are remembered by their media source.
const aacRefused = new Set()
const sourceOf = (url) => (/[?&]mediaSourceId=([^&#]+)/i.exec(url) || [])[1]
const playableSound = (url, format) =>
  format === 'hls' && aacRefused.has(sourceOf(url)) && !/[?&]AllowAudioStreamCopy=/i.test(url) ? `${url}&AllowAudioStreamCopy=false` : url

// The node ends a stream once it has played as long as the stream says it is. A server's HLS says what the
// file does, and when the last picture falls short of that the node waits for the rest, still "playing",
// for good. A position that stops moving this near the end is the end. A live channel's HLS has a length too,
// the few seconds it holds, and always plays close to it, so it's left out.
const END_SECONDS = 5
const END_STILL_MS = 1500
const END_CHECK_MS = 250

const ranges = (list) => ({ length: list.length, start: (i) => list[i][0], end: (i) => list[i][1] })
const px = (v) => parseFloat(v) || 0

export const createVideoElement = (sg, layer) => {
  const listeners = {}
  // Listeners, then the on<event> property, as an element calls both.
  const fire = (name) => {
    const e = { type: name, target: el }
    for (const l of (listeners[name] || []).slice()) {
      if (l.once) off(name, l.fn)
      l.fn.call(el, e)
    }
    if (typeof el['on' + name] === 'function') el['on' + name](e)
  }
  const off = (name, fn) => {
    listeners[name] = (listeners[name] || []).filter((l) => l.fn !== fn)
  }

  // What one stream has been through. load() starts a new one.
  const fresh = () => ({
    state: 'none',
    loaded: false,
    paused: true,
    started: false,
    meta: false,
    position: 0,
    duration: NaN,
    seeking: false,
    target: 0,
    ended: false,
    error: null,
    tracks: [],
    track: '',
    ready: 0,
    buf: null,
  })
  let node = null
  let src = ''
  let autoLoad = false
  let pendingStart = 0
  let muted = false
  let st = fresh()
  const box = { x: 0, y: 0, w: 1920, h: 1080 }
  const set = (k, v) => node && sg.set(node, k, v)
  const control = (c) => set('control', c)

  const started = () => {
    if (st.started) return
    st.started = true
    st.ready = 4
    if (!st.meta) {
      st.meta = true
      fire('loadedmetadata')
    }
    fire('loadeddata')
  }
  const seekLanded = () => {
    if (!st.seeking) return
    st.seeking = false
    fire('seeked')
  }

  const ended = () => {
    // The node finishes a stream that failed too, which an element doesn't call ended.
    if (st.error || st.ended) return
    st.paused = true
    st.ended = true
    fire('ended')
  }
  let endTimer = 0
  const nearEnd = () => !st.live && st.duration - st.position < END_SECONDS
  // Counted in checks rather than by the clock, so a busy thread that holds up the positions doesn't look like the end.
  const watchEnd = () => {
    if (endTimer || !nearEnd()) return
    const mine = st
    let at = st.position
    let still = 0
    endTimer = setInterval(() => {
      const over = mine !== st || st.ended || st.error || !nearEnd()
      if (!over) {
        still = st.position === at && st.state === 'playing' && !st.paused && !st.seeking ? still + END_CHECK_MS : 0
        at = st.position
        if (still < END_STILL_MS) return
      }
      clearInterval(endTimer)
      endTimer = 0
      if (!over) ended()
    }, END_CHECK_MS)
  }

  const observe = (n) => {
    sg.set(n, 'onState', (s) => {
      // A stopped stream's last events (a late error, its finish) come in before the node says
      // stopped, and belong to it, not to the stream loading now.
      if (st.awaitStop) {
        if (s === 'stopped' || Date.now() > st.awaitStop) st.awaitStop = 0
        if (st.awaitStop || s === 'stopped') return
      }
      const was = st.state
      st.state = s
      if (s === 'buffering') {
        fire('waiting')
      } else if (s === 'playing') {
        started()
        // A seek made while paused plays once it lands, and the element stays paused.
        if (st.paused) return control('pause')
        seekLanded()
        fire('canplay')
        fire('playing')
      } else if (s === 'paused') {
        started()
        seekLanded()
        // A wait before it, like a seek's, is over.
        if (was === 'buffering') fire('canplay')
        if (!st.paused) {
          st.paused = true
          fire('pause')
        }
      } else if (s === 'finished') {
        ended()
      } else if (s === 'error') {
        st.error = { code: st.errorCode || 4, message: st.errorMsg || 'playback failed' }
        const refused = /Unsupported AAC/i.test(st.errorStr) && sourceOf(src)
        if (refused) aacRefused.add(refused)
        console.warn(`[video] error ${st.errorCode} ${st.errorMsg || ''}`)
        fire('error')
      }
    })
    // The SDK reports position and duration in milliseconds.
    sg.set(n, 'onPosition', (ms) => {
      if (typeof ms !== 'number') return
      const p = ms / 1000
      st.position = p
      if (st.seeking && Math.abs(p - st.target) < 2) seekLanded()
      fire('timeupdate')
      watchEnd()
    })
    sg.set(n, 'onDuration', (ms) => {
      if (!(ms > 0)) return
      st.duration = ms / 1000
      if (!st.meta) {
        st.meta = true
        if (!st.ready) st.ready = 1
        fire('loadedmetadata')
      }
      fire('durationchange')
    })
    sg.set(n, 'onErrorCode', (c) => (st.errorCode = c))
    sg.set(n, 'onErrorMsg', (m) => (st.errorMsg = m))
    sg.set(n, 'onErrorStr', (s) => (st.errorStr = s))
    sg.set(n, 'onAvailableAudioTracks', (list) => {
      st.tracks = Array.isArray(list) ? list : []
    })
    sg.set(n, 'onCurrentAudioTrack', (t) => (st.track = t))
    // An HLS stream's downloaded segments say how far it has buffered, in milliseconds. A file
    // played directly reports none, so it shows no buffered range.
    sg.set(n, 'onDownloadedSegment', (seg) => {
      if (!seg || !(seg.segDuration > 0)) return
      const from = seg.segStartTime / 1000
      const to = from + seg.segDuration / 1000
      if (st.buf) {
        st.buf[0] = Math.min(st.buf[0], from)
        st.buf[1] = Math.max(st.buf[1], to)
      } else st.buf = [from, to]
    })
    // A held stream stays in buffering and reports no position until it plays. Its finished
    // prebuffer is what makes it ready, and a seek made while it waits lands once the prebuffer
    // has started over and finished again.
    sg.set(n, 'onBufferingStatus', (b) => {
      if (!b || !st.prebuffered) return
      if (st.seeking) {
        if (!b.prebufferDone) st.prebufferReset = true
        else if (st.prebufferReset) {
          st.position = st.target
          seekLanded()
          started()
          fire('canplay')
        }
      } else if (b.prebufferDone && !st.started) {
        started()
        fire('canplay')
      }
    })
  }

  const ensureNode = () => {
    if (node) return node
    node = sg.create('video')
    sg.set(node, 'enableUI', false)
    sg.set(node, 'notificationInterval', 0.25)
    sg.set(node, 'translation', [box.x, box.y])
    sg.set(node, 'width', box.w)
    sg.set(node, 'height', box.h)
    observe(node)
    sg.insert(layer(), node)
    return node
  }

  const audioTracks = () =>
    st.tracks.map((t) => ({
      language: t.Language || '',
      label: t.Name || '',
      get enabled() {
        return st.track === t.Track
      },
      set enabled(on) {
        if (on && st.track !== t.Track) {
          st.track = t.Track
          set('audioTrack', t.Track)
        }
      },
    }))

  // Only the box the engine places the picture in. The node keeps the picture's shape inside it.
  const style = {}
  for (const key of ['left', 'top', 'width', 'height']) {
    Object.defineProperty(style, key, {
      get: () => `${key === 'left' ? box.x : key === 'top' ? box.y : key === 'width' ? box.w : box.h}px`,
      set: (v) => {
        if (key === 'left') box.x = px(v)
        else if (key === 'top') box.y = px(v)
        else if (key === 'width') box.w = px(v)
        else box.h = px(v)
        if (!node) return
        set('translation', [box.x, box.y])
        set('width', box.w)
        set('height', box.h)
      },
    })
  }

  const ACTIVE = { buffering: 1, playing: 1, paused: 1, error: 1, finished: 1 }
  const reset = () => {
    const active = !!node && !!ACTIVE[st.state]
    if (node) control('stop')
    st = fresh()
    if (active) st.awaitStop = Date.now() + 3000
  }

  const el = {
    style,
    parentNode: {},
    firstChild: null,
    removeChild() {},
    autoplay: true,
    defaultMuted: false,
    volume: 1,
    playbackRate: 1,
    type: '',
    addEventListener(name, fn, opts) {
      const list = listeners[name] || (listeners[name] = [])
      list.push({ fn, once: !!(opts && opts.once) })
    },
    removeEventListener: off,
    removeAttribute(name) {
      if (name === 'src') src = ''
    },
    canPlayType: (t) => (FORMAT[String(t || '').toLowerCase()] ? 'maybe' : ''),
    get src() {
      return src
    },
    // As in a browser, a src starts loading by itself, unless load() is called in the same turn.
    set src(v) {
      src = String(v || '')
      if (!src) return
      autoLoad = true
      queueMicrotask(() => {
        if (autoLoad) el.load()
      })
    },
    get muted() {
      return muted
    },
    set muted(on) {
      muted = !!on
      set('mute', muted)
    },
    // Starts the stream in src, or with src cleared, stops the one playing.
    load() {
      autoLoad = false
      const startAt = pendingStart
      pendingStart = 0
      reset()
      if (!src) {
        if (node) set('visible', false)
        return
      }
      ensureNode()
      const split = splitStart(src)
      const format = streamFormat(split.url, el.type)
      const url = playableSound(split.url, format)
      const start = split.start || startAt || 0
      const content = sg.create('contentNode')
      sg.set(content, 'url', url)
      sg.set(content, 'streamFormat', format)
      if (start > 0) sg.set(content, 'playStart', start)
      if (/^https:/i.test(url)) sg.set(content, 'HttpCertificatesFile', 'common:/certs/ca-bundle.crt')
      st.position = start
      st.live = /[?&]LiveStreamId=[^&]/i.test(url)
      st.loaded = true
      set('visible', true)
      set('content', content)
      set('mute', muted)
      if (el.autoplay) {
        st.paused = false
        control('play')
      } else {
        // A held stream (a watch party's) buffers and waits, and starts with play, not resume.
        st.prebuffered = true
        control('prebuffer')
      }
    },
    // A play while it's already going, as the engine asks for after loadedmetadata, does nothing.
    play() {
      if (!src || !node || !st.paused) return Promise.resolve()
      st.paused = false
      control(st.started && !st.ended && !st.prebuffered ? 'resume' : 'play')
      st.prebuffered = false
      st.ended = false
      return Promise.resolve()
    },
    pause() {
      if (st.paused) return
      st.paused = true
      control('pause')
      fire('pause')
    },
    get paused() {
      return st.paused
    },
    get ended() {
      return st.ended
    },
    get seeking() {
      return st.seeking
    },
    get currentTime() {
      return st.seeking ? st.target : st.position
    },
    set currentTime(t) {
      const to = Math.max(0, Number(t) || 0)
      // Before a stream loads, a time is where it starts.
      if (autoLoad || !st.loaded) {
        pendingStart = to
        st.position = to
        return
      }
      if (st.prebuffered) {
        // A held stream already waiting at that spot has nothing to load.
        if (!st.seeking && Math.abs(to - st.position) < 0.5) {
          queueMicrotask(() => {
            fire('seeking')
            fire('seeked')
          })
          return
        }
        st.prebufferReset = false
      }
      st.target = to
      st.seeking = true
      st.ended = false
      st.buf = null
      fire('seeking')
      // A paused element stays paused once the seek lands.
      set('autoplayAfterSeek', !st.paused)
      set('seek', to)
    },
    get duration() {
      return st.duration
    },
    get readyState() {
      return st.ready
    },
    get error() {
      return st.error
    },
    get buffered() {
      return ranges(st.buf ? [st.buf] : [])
    },
    get seekable() {
      return ranges(st.duration > 0 ? [[0, st.duration]] : [])
    },
    get audioTracks() {
      return audioTracks()
    },
    videoWidth: 0,
    videoHeight: 0,
    // Stops and lets go of the stream, for the platform's cleanup.
    release() {
      src = ''
      reset()
      if (node) {
        set('content', null)
        set('visible', false)
      }
    },
  }
  return el
}
