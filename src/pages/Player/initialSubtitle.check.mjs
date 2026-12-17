// Self-check for format priority in initialSubtitle.js: node src/pages/Player/initialSubtitle.check.mjs
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({
	resolve(spec, ctx, next) {
		if ((spec.startsWith('.') || spec.startsWith('file:')) && !/\.(m?js|json)$/.test(spec)) spec += '.js';
		return next(spec, ctx);
	},
	load(url, ctx, next) {
		if (url.endsWith('/services/subtitlePrefs.js')) {
			return {
				format: 'module',
				shortCircuit: true,
				source: 'export const getItemSubtitlePref = async () => undefined; export const getSeriesSubtitlePref = async () => null'
			};
		}
		return next(url, ctx);
	}
});

const {detailsSubtitlePosition, resolveInitialSubtitle} = await import('./initialSubtitle.js');

const item = {Id: 'item-1'};
const prefs = {subtitleLanguage: 'eng', subtitleMode: 'always'};
const pick = (subtitleStreams, settings = prefs) =>
	resolveInitialSubtitle({subtitleStreams}, item, undefined, settings, null);

// Burn-in bitmap codecs lose to a same-language SRT even when listed first or marked default.
for (const codec of ['dvdsub', 'vobsub', 'dvd_subtitle', 'dvbsub', 'dvb_subtitle']) {
	const bitmapFirst = [
		{index: 2, language: 'eng', codec, isDefault: true},
		{index: 3, language: 'eng', codec: 'subrip'}
	];
	assert.equal((await pick(bitmapFirst)).index, 3, `${codec} listed first + default must lose to subrip`);

	const srtFirst = [
		{index: 2, language: 'eng', codec: 'srt'},
		{index: 3, language: 'eng', codec}
	];
	assert.equal((await pick(srtFirst)).index, 2, `${codec} listed second must lose to srt`);
}

// Client-rendered PGS (including hdmv_pgs) beats ASS, which beats SRT, which beats burn-in.
for (const pgsCodec of ['pgs', 'pgssub', 'hdmv_pgs', 'hdmv_pgs_subtitle']) {
	const ranked = [
		{index: 2, language: 'eng', codec: 'dvdsub'},
		{index: 3, language: 'eng', codec: 'subrip'},
		{index: 4, language: 'eng', codec: 'ass'},
		{index: 5, language: 'eng', codec: pgsCodec}
	];
	assert.equal((await pick(ranked)).index, 5, `${pgsCodec} wins when pgsDirectPlay is on`);
}

// When PGS rendering is off, PGS drops below SRT (and ASS when assDirectPlay is on).
{
	const streams = [
		{index: 2, language: 'eng', codec: 'pgssub', isDefault: true},
		{index: 3, language: 'eng', codec: 'subrip'}
	];
	assert.equal((await pick(streams, {...prefs, enablePgsRendering: false})).index, 3, 'PGS loses to SRT when enablePgsRendering is false');
}

// When ASS direct play is off, ASS drops below SRT.
{
	const streams = [
		{index: 2, language: 'eng', codec: 'ass', isDefault: true},
		{index: 3, language: 'eng', codec: 'subrip'}
	];
	assert.equal((await pick(streams)).index, 2, 'ASS beats SRT when assDirectPlay is on');
	assert.equal((await pick(streams, {...prefs, assDirectPlay: false})).index, 3, 'ASS loses to SRT when assDirectPlay is false');
}

// Tracks marked isBurnIn or DeliveryMethod=Encode drop below direct-play SRT regardless of codec.
{
	const encodedPgs = [
		{index: 2, language: 'eng', codec: 'pgssub', isBurnIn: true, isDefault: true},
		{index: 3, language: 'eng', codec: 'subrip'}
	];
	assert.equal((await pick(encodedPgs)).index, 3, 'isBurnIn PGS loses to direct-play SRT');

	const encodeDelivery = [
		{index: 2, language: 'eng', codec: 'subrip', isExternal: false, deliveryMethod: 'Encode', isDefault: true},
		{index: 3, language: 'eng', codec: 'subrip', isExternal: false, deliveryMethod: 'External'}
	];
	assert.equal((await pick(encodeDelivery)).index, 3, 'Encode delivery loses to embedded External-delivered SRT');

	// Embedded SRT extracted by the server (isExternal: false, deliveryMethod: 'External')
	// must not be treated as an external file by byStorage and lose to embedded dvdsub.
	const extractedSrtVsDvd = [
		{index: 2, language: 'eng', codec: 'dvdsub', isExternal: false, deliveryMethod: 'Encode', isDefault: true},
		{index: 3, language: 'eng', codec: 'subrip', isExternal: false, deliveryMethod: 'External'}
	];
	assert.equal((await pick(extractedSrtVsDvd)).index, 3, 'embedded extracted SRT beats embedded dvdsub');
}

// A burn-in track is still picked when it is the only matching track.
{
	const dvdOnly = [{index: 2, language: 'eng', codec: 'dvdsub'}];
	assert.equal((await pick(dvdOnly)).index, 2, 'single dvdsub track is still selected');
}

// Details screen resolves against raw MediaStreams (no isBurnIn populated).
for (const codec of ['dvdsub', 'vobsub', 'dvd_subtitle', 'dvbsub', 'dvb_subtitle']) {
	const mediaSource = {
		MediaStreams: [
			{Type: 'Video', Index: 0, Codec: 'h264'},
			{Type: 'Audio', Index: 1, Codec: 'aac', Language: 'eng'},
			{Type: 'Subtitle', Index: 2, Codec: codec, Language: 'eng', IsDefault: true},
			{Type: 'Subtitle', Index: 3, Codec: 'subrip', Language: 'eng'}
		]
	};
	assert.equal(await detailsSubtitlePosition(item, mediaSource, prefs), 1, `details picks SRT over ${codec}`);
}

console.log('initialSubtitle ok');
