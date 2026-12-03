// The collections, genres and playlists given a home row of their own. Each is a row in the home
// layout with the id the other clients build for it, so the layout reads the same everywhere.

export const PICK_SOURCES = {
	collections: {section: 'collection', gate: 'displayCollectionsRows'},
	genres: {section: 'genre', gate: 'displayGenresRows'},
	playlists: {section: 'playlist', gate: 'displayPlaylistsRows'},
	// A Silo home section (Recommended for you, Seasonal picks and the rest), by its id, or as Moonbase's admin defaults
	// name one, `type:<section type>`, which stands for the profile's first section of that type. Silo only.
	server: {section: 'server', gate: null}
};

export const isServerSectionRow = (row) => Boolean(row && row.source === 'server' && row.itemId);
// Moonbase can't know a server's section ids, so its rows name a type, and keep their place whatever the server lists.
export const isSectionTypeRow = (row) => isServerSectionRow(row) && String(row.itemId).startsWith('type:');

export const isPickedRow = (row) => Boolean(row && PICK_SOURCES[row.source] && row.itemId);

const itemKey = (row) => String(row.itemId).toLowerCase();

// The rows found in the lists, joined to the arranged ones by item, so a row Moonbase saved under
// another address of the active server's is still found. The saved row stays with its name kept
// current, and copies an older version of the app added are folded into it. A switched-on row under
// an address this device doesn't know may belong to a server it hasn't saved, so it's kept first and
// never dropped. Only a row under the list's own address is dropped as gone, and a list that came
// back empty proves nothing, since a failed request looks the same. What's new comes back in added,
// switched off.
export const mergeFoundRows = (rows, found, activeUrl, others = null) => {
	const lists = {};
	found.forEach((row) => {
		const key = `${row.source} ${serverKey(row.serverUrl)}`;
		(lists[key] = lists[key] || {source: row.source, serverUrl: row.serverUrl, items: []}).items.push(row);
	});
	let kept = rows;
	const added = [];
	let changed = false;
	Object.keys(lists).forEach((key) => {
		const {source, serverUrl, items} = lists[key];
		const onServer = (row) => isSameServer(row.serverUrl, serverUrl);
		const ofList = (row) => isPickedRow(row) && !isSectionTypeRow(row) && row.source === source;
		const widened = isSameServer(serverUrl, activeUrl);
		const byItem = {};
		kept.forEach((row, i) => {
			if (ofList(row) && (widened ? isActiveServerRow(row.serverUrl, activeUrl, others) : onServer(row))) {
				(byItem[itemKey(row)] = byItem[itemKey(row)] || []).push(i);
			}
		});
		const next = kept.slice();
		const keep = {};
		const folded = {};
		const seen = {};
		items.forEach((item) => {
			// Paging while the library changes can list an item twice.
			if (seen[itemKey(item)]) return;
			seen[itemKey(item)] = true;
			const matches = byItem[itemKey(item)];
			if (!matches) {
				added.push(item);
				return;
			}
			const foreignOn = (i) => kept[i].enabled && !onServer(kept[i]);
			const pick = matches.find(foreignOn) ?? matches.find((i) => kept[i].enabled) ?? matches[0];
			matches.forEach((i) => {
				if (i !== pick && !foreignOn(i)) folded[i] = true;
			});
			keep[pick] = true;
			if (kept[pick].name !== item.name) {
				next[pick] = {...kept[pick], name: item.name};
				changed = true;
			}
		});
		kept = next.filter((row, i) => keep[i] || !(folded[i] || (ofList(row) && onServer(row))));
		if (kept.length !== next.length) changed = true;
	});
	return {rows: kept, added, changed};
};

const withoutTrailingSlash = (url) => String(url || '').trim().replace(/\/+$/, '');

// Clients spell the same server with and without a trailing slash.
export const serverKey = (url) => withoutTrailingSlash(url).toLowerCase();

export const isSameServer = (a, b) => serverKey(a) === serverKey(b);

// Every address the saved servers other than the active one are known by, signed in or not, or
// null while the list is unknown. A Plex server's address moves between home and away.
export const otherSavedServerKeys = (activeUrl, servers) => {
	if (!Array.isArray(servers) || !servers.length) return null;
	const active = serverKey(activeUrl);
	const keys = [];
	servers.forEach((server) => {
		const addresses = [server.url].concat(server.candidateAddresses || []).map(serverKey);
		if (addresses.indexOf(active) < 0) keys.push(...addresses);
	});
	return keys;
};

// Moonbase stamps a row with the address its config page was opened at, often not the one this
// client uses, so a row whose address no other saved server has is the active server's too.
export const isActiveServerRow = (rowUrl, activeUrl, others) =>
	isSameServer(rowUrl, activeUrl) || (others != null && others.indexOf(serverKey(rowUrl)) < 0);

export const makePickedRow = ({source, serverUrl, itemId, name}, enabled, order) => {
	const server = withoutTrailingSlash(serverUrl);
	return {
		id: `pluginDynamic:${source}:${server}:${PICK_SOURCES[source].section}:${itemId}`,
		name,
		enabled,
		order,
		source,
		serverUrl: server,
		itemId
	};
};

// A Seerr discover slider given a home row. Its section is the slider's id and its item the
// slider's type, so a slider that was replaced by one of another type isn't mistaken for it.
export const makeSeerrSliderRow = ({serverUrl, sliderId, sliderType, name}, enabled, order) => {
	const server = withoutTrailingSlash(serverUrl);
	return {
		id: `pluginDynamic:seerr:${server}:${sliderId}:${sliderType}`,
		name,
		enabled,
		order,
		source: 'seerr',
		serverUrl: server,
		sliderId: String(sliderId),
		sliderType: String(sliderType)
	};
};

export const isSeerrSliderRow = (row) => Boolean(row && row.source === 'seerr' && row.sliderId);

// A picked row answers to the switch of the list it came from, and another server's collections
// only show while multi-server libraries is on.
export const isPickedRowShown = (row, settings, currentServerUrl, serverType, others = null) => {
	// Moonbase's defaults leave the server off a section-type row: it stands for whichever Silo the profile is on.
	if (row.source === 'server') return serverType === 'silo' && (!row.serverUrl || isActiveServerRow(row.serverUrl, currentServerUrl, others));
	if (!settings[PICK_SOURCES[row.source].gate]) return false;
	if (isActiveServerRow(row.serverUrl, currentServerUrl, others)) return true;
	return row.source === 'collections' && settings.unifiedLibraryMode === true;
};

// The Silo section a server row shows, to name it in the app's language. A section-type row from
// Moonbase's defaults shows the first section of its type, and counts only while it keeps that
// section's own title: a name the admin gave it stays. Case is ignored, since Moonbase's stock
// names are Silo's in sentence case ("Hidden gems").
export const findServerSection = (sections, row) => {
	const own = sections.find((entry) => entry.id === row.itemId);
	if (own) return own;
	const typed = sections.find((entry) => `type:${entry.kind}` === row.itemId);
	return typed && (!row.name || row.name.toLowerCase() === String(typed.title).toLowerCase()) ? typed : null;
};
