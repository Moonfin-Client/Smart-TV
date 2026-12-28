/* Static file server for Moonfin on Hisense VIDAA.
 *
 * VIDAA's browser gives file:// pages no network access, so the app has to be
 * served over http. The TV ships Node 20 as /APPS/pkgs/tv.vidaa.app.phoenix/CHA/bin/phoenix;
 * this script runs on it and binds 127.0.0.1 only.
 *
 *   phoenix serve.js [rootDir] [port]
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(process.argv[2] || path.join(__dirname, 'www'));
const PORT = Number(process.argv[3] || 8099);

const TYPES = {
	'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
	'.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
	'.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2',
	'.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.mp3': 'audio/mpeg'
};

// Each build is served under its own path, /b/<build>/, so the browser can
// never mix files from two versions. "/" redirects to the current build and is
// never cached; everything under /b/<build>/ is, for good. A page still open
// from an earlier install asks under its own build id and gets an uncached 410,
// so it can't cache this build's bytes under the old URL; reopening the app
// loads "/". Files asked for outside /b/, like the launcher's icon, keep their
// URL from one build to the next, so the browser checks those every time.
//
// The packager writes the build id, the version and a hash of the app's files,
// beside this script, and it names the www beside this script and nothing
// else. Any other root, a checkout's dist say, has no id of its own: it is
// served under the time this server started, and the browser checks its files
// every time, since nothing says they stay the same.
const packagedId = () => {
	try {
		if (fs.realpathSync(ROOT) !== fs.realpathSync(path.join(__dirname, 'www'))) return '';
		const id = fs.readFileSync(path.join(__dirname, 'build-id'), 'utf8').trim();
		return /^[A-Za-z0-9._-]{1,64}$/.test(id) ? id : '';
	} catch (e) {
		return '';
	}
};
const PACKAGED = packagedId();
const BUILD = PACKAGED || String(Date.now());
const BUILD_PREFIX = /^\/b\/([^/]+)(\/.*)?$/;

const server = http.createServer((req, res) => {
	let rel;
	try {
		rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
	} catch (e) {
		res.writeHead(400); return res.end();
	}
	if (rel.includes('\0')) { res.writeHead(400); return res.end(); }
	if (rel === '/' || rel === '/index.html') {
		res.writeHead(302, {Location: `/b/${BUILD}/`, 'Cache-Control': 'no-store'});
		return res.end();
	}
	const versioned = BUILD_PREFIX.exec(rel);
	if (versioned) {
		if (versioned[1] !== BUILD) {
			res.writeHead(410, {'Cache-Control': 'no-store'});
			return res.end('stale build');
		}
		rel = versioned[2] || '/';
	}
	let file = path.join(ROOT, path.normalize(rel));
	if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
	fs.stat(file, (err, st) => {
		if (!err && st.isDirectory()) file = path.join(file, 'index.html');
		fs.readFile(file, (err2, data) => {
			if (err2) { res.writeHead(404, {'Cache-Control': 'no-store'}); return res.end('not found'); }
			res.writeHead(200, {
				'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
				'Cache-Control': versioned && PACKAGED ? 'public, max-age=31536000, immutable' : 'no-cache'
			});
			res.end(data);
		});
	});
});

// A port still held by a server that is shutting down ends this one with an
// error, so whoever started it can try again.
server.on('error', (e) => {
	console.error(`moonfin: ${e.code || e.message}`);
	process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => console.log(`moonfin: serving ${ROOT} build ${BUILD} on http://127.0.0.1:${PORT}/`));
