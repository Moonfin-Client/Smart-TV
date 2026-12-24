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

  // A draw schedules the next frame, so one asked for in between would leave a second loop running.
  ;['render', 'blendRender', 'lossyRender'].forEach(function (name) {
    var draw = self[name]
    self[name] = function (force) {
      clearTimeout(self.rafId)
      draw(force)
    }
  })

  onmessage = function (message) {
    var data = message.data
    // The library sends the messages it kept again a little after it could, which would put them behind this one.
    if (calledMain && messageResenderTimeout) {
      clearTimeout(messageResenderTimeout)
      messageResender()
    }
    // Until the track and fonts are in, the library keeps every message and sends it here again.
    if (!calledMain) octopusMessage(message)
    else if (data.target === 'player-clock') {
      if (data.jumped) shown = 0
      clock = data
    } else if (data.target === 'draw-now') {
      // Drawn even if nothing changed, and answered once that frame is on its way. The library takes a 'ready'
      // message for its own and ignores it.
      self.getRenderMethod()(true)
      postMessage({ target: 'ready', drawn: data.id })
    } else {
      if (data.target === 'video' && data.isPaused) clock = null
      octopusMessage(message)
    }
  }
})()
