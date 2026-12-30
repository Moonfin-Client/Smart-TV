const {existsSync} = require('fs');
const {join} = require('path');

// Tells the shell which component has the player's views, in a build with the engine.
const autolink = {
	MoonfinPlayer: {
		uiComponentName: '/org.moonfin.player',
		linkDynamic: true,
		components: ['MoonfinVideo', 'MoonfinSubtitles']
	}
};

module.exports = existsSync(join(__dirname, 'engine')) ? {dependency: {platforms: {kepler: {autolink}}}} : {};
