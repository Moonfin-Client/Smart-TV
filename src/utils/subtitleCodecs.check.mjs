// Self-check for subtitleCodecs.js: node src/utils/subtitleCodecs.check.mjs
import assert from 'node:assert/strict'
import { isBurnInSubtitleCodec, isPgsSubtitleCodec, isTextSubtitleCodec } from './subtitleCodecs.js'

// DVD, DVB and XSUB bitmaps have no renderer here, under each server's name for them: Jellyfin and Emby's dvdsub,
// Silo's ffprobe names (dvd_subtitle, dvb_subtitle), Plex's vobsub.
for (const codec of ['dvdsub', 'dvd_subtitle', 'DVD_SUBTITLE', 'vobsub', 'dvbsub', 'dvb_subtitle', 'xsub']) {
	assert.equal(isBurnInSubtitleCodec(codec), true, codec)
}
// PGS is drawn here, and text is never burned in for its codec alone.
for (const codec of ['hdmv_pgs_subtitle', 'pgssub', 'subrip', 'ass', '', null]) {
	assert.equal(isBurnInSubtitleCodec(codec), false, String(codec))
}
assert.equal(isPgsSubtitleCodec('hdmv_pgs_subtitle'), true)
assert.equal(isTextSubtitleCodec('dvd_subtitle'), false)
console.log('subtitleCodecs ok')
