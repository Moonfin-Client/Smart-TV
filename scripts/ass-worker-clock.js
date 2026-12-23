// Appended to the libass-wasm workers by subtitle-assets.mjs. ES5, since the legacy worker runs on
// the oldest sets. The app sends points of a running clock and the time is worked out from the last
// one as each frame is drawn, so a message that waited behind a slow frame doesn't make it late.
(function () {
  var clock = null
  var shown = 0
  var octopusTime = self.getCurrentTime
  var octopusMessage = onmessage

  self.getCurrentTime = function () {
    if (!clock || self._isPaused) return octopusTime()
    var seconds = Math.min(clock.seconds + (Math.max(0, Date.now() - clock.at) / 1000) * clock.rate, clock.until)
    // A line that has just changed would change back if the time did.
    shown = Math.max(shown, seconds)
    return shown
  }

  // Draws the time it is at even if nothing changed, and says so once that frame is on its way. The library
  // takes a 'ready' message for its own and ignores it.
  function drawNow(id) {
    if (!self.octObj || !self.ass_track) {
      setTimeout(function () {
        drawNow(id)
      }, 50)
      return
    }
    dropNextFrame()
    self.getRenderMethod()(true)
    postMessage({ target: 'ready', drawn: id })
  }

  function dropNextFrame() {
    if (!self.rafId) return
    clearTimeout(self.rafId)
    self.rafId = null
  }

  onmessage = function (message) {
    var data = message.data
    if (data.target === 'player-clock') {
      if (!clock || data.jumped) shown = 0
      clock = data
      return
    }
    if (data.target === 'draw-now') {
      drawNow(data.id)
      return
    }
    if (data.target === 'video' && data.isPaused) clock = null
    // These draw at once and then schedule the next frame, which would leave a second loop running.
    if (data.target === 'canvas' || data.target === 'set-track' || data.target === 'free-track') dropNextFrame()
    octopusMessage(message)
  }
})()
