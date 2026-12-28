import $L from '../../../services/i18n.js'

// Render only fixed labels, public port numbers, HTTP status and elapsed time.
// This report lives on the login screen and never enters the server log or settings.
export const discoveryLabels = () => {
	const labels = {
		waiting: $L('Waiting'),
		timeout: $L('No response'),
		bodyTimeout: $L('Body timed out'),
		network: $L('Network or access error'),
		readError: $L('Read failed'),
		unsupported: $L('Fetch unavailable'),
		redirect: $L('Redirected'),
		http: $L('HTTP error'),
		large: $L('Response too large'),
		json: $L('Invalid JSON'),
		product: $L('Other service'),
		identity: $L('Invalid ID'),
		found: $L('Jellyfin found'),
		saved: $L('Already saved'),
		duplicate: $L('Same server')
	};
	const line = (row) => {
		const status = Number.isInteger(row.status) && row.status >= 100 && row.status < 600 ? 'HTTP ' + row.status : '';
		const time = Number.isFinite(row.ms) ? $L('{time} ms').replace('{time}', row.ms) : '';
		return [row.port, status, labels[row.result] || '—', time].filter(Boolean).join('   ·   ');
	};
	const message = (report) => {
		if (!report) return $L('No local discovery data.');
		const header = 'jellyfin.local   ·   HTTP   ·   ' + $L('limit {seconds} s').replace('{seconds}', report.deadline / 1000);
		const lan = report.lan;
		const states = {
			locating: $L('Getting the TV address…'),
			unavailable: $L('Local IPv4 unavailable'),
			unsupported: $L('Search unavailable in this browser'),
			saved: $L('Choose Retry to search again'),
			cancelled: $L('Search stopped'),
			deadline: $L('Time limit reached'),
			searching: $L('Searching…'),
			complete: $L('Search complete')
		};
		const progress = $L('Local network') + ' · HTTP 8096 · ' + states[lan.state];
		const count = $L('Hosts checked {count}').replace('{count}', lan.checked) +
			'   ·   ' + $L('Servers found {count}').replace('{count}', lan.matches);
		const rows = report.rows;
		let hint = '';
		if (lan.matches) hint = $L('Close this window and select a server.');
		else if (lan.state === 'searching' || lan.state === 'locating') hint = $L('Search continues after you close this window.');
		else if (rows.some((row) => row.result === 'waiting' && lan.state !== 'cancelled')) hint = $L('Checking the server name…');
		else if (rows.some((row) => row.result === 'saved')) hint = $L('Look in your saved servers.');
		else if (rows.some((row) => row.result === 'found')) hint = $L('Close this window and select your server.');
		else if (rows.some((row) => row.status >= 100)) hint = $L('Check the Jellyfin port and base path.');
		else hint = $L('For a different port or base path use Add Server.');
		return [progress, count, '', header, ...rows.map(line), '', hint].join('\n');
	};
	return {
		title: $L('Discovery diagnostics'),
		addressTitle: $L('Choose a server address'),
		addressHint: $L('Anyone on this network can suggest an address. Only trust an HTTPS domain you recognize.'),
		trust: $L('Trust HTTPS domain'),
		local: $L('Local'),
		unavailable: $L('Could not verify the address. Select the server to try again.'),
		retry: $L('Retry'),
		changed: $L('Server identity changed. Search again.'),
		close: $L('Close'),
		message
	};
};
