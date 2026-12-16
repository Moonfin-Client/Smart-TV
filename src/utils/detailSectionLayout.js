import {hiddenSet} from './buttonLayout';

// The parts of the Details screen a viewer can switch off, kept per kind of device like the
// metadata row and shared with Moonfin Core through the plugin. Only the TV list
// (hiddenDetailSectionsTv) is read and written here. Ids are what gets stored, so renaming one
// brings back whatever the viewer had hidden with it. There's no order, since each style lays
// its sections out itself.

const CLASSIC = 'v1';
const MODERN = 'v2';
const SPOTLIGHT = 'v3';
const NOUVEAU = 'v4';
const MINIMALIST = 'v5';
const STAGE = 'v6';
const PREMIERE = 'v7';
const QUICK_LOOK = 'v8';
const FROST = 'v9';
const MARQUEE = 'v10';
const ALL_PAGE_STYLES = [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, MINIMALIST, STAGE, PREMIERE, FROST, MARQUEE];

// Where a section sits on the settings screen. The Seerr group takes the Seerr display name.
export const DETAIL_SECTION_GROUPS = [
	{id: 'header', label: 'Header'},
	{id: 'sections', label: 'Sections'},
	{id: 'seerr'},
	{id: 'person', label: 'Person pages'},
	{id: 'collection', label: 'Collection pages'}
];

// Each style draws only some of these, in its own way: the cast is a row on Classic, a tab on
// Modern, a card on Spotlight and a rail on Nouveau, and one switch covers every one of them.
// `styles` lists the styles that draw the section themselves. Person pages open on their own
// screen under every style but Nouveau, which draws them itself, so those count for all four, apart from
// the music videos Spotlight's person page leaves out.
//
// Labels are plain English and get translated where they're shown, with $L(section.label).
const DETAIL_SECTIONS = [
	{id: 'logo', label: 'Logo', subtitle: 'Shows the title as text when off', group: 'header', styles: [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, MINIMALIST, STAGE, PREMIERE, MARQUEE]},
	{id: 'tagline', label: 'Tagline', group: 'header', styles: ALL_PAGE_STYLES},
	{id: 'poster', label: 'Poster', group: 'header', styles: [CLASSIC]},
	{id: 'versionBadge', label: 'Version badge', group: 'header', styles: [MODERN, SPOTLIGHT, MARQUEE]},
	{id: 'upNext', label: 'Next Up', group: 'header', styles: [CLASSIC, MODERN]},
	{id: 'cast', label: 'Cast', subtitle: 'Also on collection pages', group: 'sections', styles: [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, STAGE, PREMIERE, FROST, MARQUEE]},
	{id: 'crew', label: 'Directors & writers', group: 'sections', styles: [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, STAGE, PREMIERE, FROST, MARQUEE]},
	{id: 'studios', label: 'Studios', group: 'sections', styles: [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, STAGE, PREMIERE, FROST, MARQUEE]},
	{id: 'chapters', label: 'Chapters', group: 'sections', styles: [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, STAGE, PREMIERE, FROST, MARQUEE]},
	{id: 'extras', label: 'Extras', group: 'sections', styles: [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, STAGE, PREMIERE, FROST, MARQUEE]},
	{id: 'collections', label: 'Collections', group: 'sections', styles: ALL_PAGE_STYLES},
	{id: 'moreLikeThis', label: 'More Like This', subtitle: 'Also similar albums and artists', group: 'sections', styles: [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, STAGE, PREMIERE, FROST, MARQUEE]},
	{id: 'reviews', label: 'Reviews', group: 'sections', styles: [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, STAGE, MARQUEE]},
	{id: 'moreEpisodes', label: 'More episodes', subtitle: 'On episode pages', group: 'sections', styles: [CLASSIC, MODERN, SPOTLIGHT, MINIMALIST, STAGE, PREMIERE, FROST]},
	{id: 'mediaInfo', label: 'Media info', subtitle: 'File, streams and Direct Play check', group: 'sections', styles: [MODERN, SPOTLIGHT, NOUVEAU, FROST, MARQUEE]},
	{id: 'seerrGenresTags', label: 'Genres & tags', group: 'seerr', styles: [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, STAGE, PREMIERE, FROST, MARQUEE]},
	{id: 'seerrStats', label: 'Stats', group: 'seerr', styles: [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, STAGE, PREMIERE, FROST, MARQUEE]},
	{id: 'seerrStreaming', label: 'Streaming services', group: 'seerr', styles: [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, STAGE, PREMIERE, FROST, MARQUEE]},
	{id: 'seerrRecommendations', label: 'Recommendations', group: 'seerr', styles: [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, STAGE, PREMIERE, FROST, MARQUEE]},
	{id: 'seerrSimilar', label: 'Similar titles', group: 'seerr', styles: [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, STAGE, PREMIERE, FROST, MARQUEE]},
	{id: 'seerrCollection', label: 'Collection banner', group: 'seerr', styles: [CLASSIC, MODERN, SPOTLIGHT, MARQUEE]},
	{id: 'seerrPersonAppearances', label: 'Appearances', subtitle: 'On person pages', group: 'seerr', styles: [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, MARQUEE]},
	{id: 'seerrPersonCrew', label: 'Crew credits', subtitle: 'On person pages', group: 'seerr', styles: [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, MARQUEE]},
	{id: 'biography', label: 'Biography', group: 'person', styles: [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, MARQUEE]},
	{id: 'birthplace', label: 'Birthplace', group: 'person', styles: [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, MARQUEE]},
	{id: 'guestAppearances', label: 'Guest appearances', group: 'person', styles: [CLASSIC, MODERN, SPOTLIGHT, NOUVEAU, MARQUEE]},
	{id: 'musicVideos', label: 'Music videos', group: 'person', styles: [CLASSIC, MODERN, NOUVEAU, MARQUEE]},
	{id: 'playlistOrder', label: 'Playlist order', group: 'collection', styles: [MODERN, SPOTLIGHT, NOUVEAU, MARQUEE]}
];

const isPersonSection = (section) =>
	section.group === 'person' || section.id === 'seerrPersonAppearances' || section.id === 'seerrPersonCrew';

// Whether picking `style` can put a section on screen, counting the pages it hands to another style.
// Minimalist hands people, music and books to Spotlight, and Stage, Premiere and Frost hand them to
// Modern, so only the sections those pages use come along. Quick Look's full page is Modern.
const isAvailableIn = (section, style) => {
	if (section.styles.includes(style)) return true;
	if (style === MINIMALIST) {
		return section.styles.includes(SPOTLIGHT) && !['playlistOrder', 'reviews'].includes(section.id) &&
			(section.group !== 'seerr' || isPersonSection(section));
	}
	if (style === STAGE || style === PREMIERE || style === FROST) {
		return section.styles.includes(MODERN) && (isPersonSection(section) || section.id === 'mediaInfo' || section.id === 'logo');
	}
	return style === QUICK_LOOK && section.styles.includes(MODERN);
};

// A theme's details tree follows Stage's settings, and also draws Seerr's collection banner.
const DRAWN_BY_TREE = ['seerrCollection'];

// The sections the settings screen lists for the picked style, and for the theme's details tree when
// one is on. The picked style still draws music, books and playlists then, so its sections stay
// listed. The Seerr ones only make sense once the server offers Seerr at all.
export const offeredSections = (style, seerrAvailable, tree = false) =>
	DETAIL_SECTIONS.filter((section) => (isAvailableIn(section, style) || (tree && (isAvailableIn(section, STAGE) || DRAWN_BY_TREE.includes(section.id)))) && (section.group !== 'seerr' || seerrAvailable));

// Reads the stored list once and answers for every section, so one render agrees with itself
// on what's hidden. Other clients store ids this app has no switch for, and those pass
// through untouched since a toggle only ever adds or removes its own id.
export const sectionVisibility = (stored) => {
	const off = hiddenSet(stored);
	return (id) => !off.has(id);
};

export const SHOWS_EVERYTHING = () => true;

export const toggleHiddenSection = (stored, id) => {
	const off = hiddenSet(stored);
	if (off.has(id)) off.delete(id);
	else off.add(id);
	return [...off];
};
