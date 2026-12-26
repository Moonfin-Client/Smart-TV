'use strict';
/* Install / uninstall helper for the Moonfin package on Hisense VIDAA.
 * Runs on the TV's own Node (phoenix).
 *
 *   phoenix setup.js install     (from the package postinst, as root)
 *   phoenix setup.js uninstall   (from the package prerm, as root)
 *
 * Also exports ensureAppEntry() for the boot service.
 *
 * Every vendor file it edits is backed up once to BACKUP_DIR first, and the
 * edit stops if that backup fails. The new contents go to a temporary file
 * beside the original, get the original's owner and mode, are synced, and
 * then replace it with one rename, so a failed write or a power cut leaves
 * either the old file or the new one, never an empty one. An empty
 * Appinfo.json leaves the home screen black on some VIDAA builds.
 *
 * An install counts as done only once the server answers on its port. When a
 * step fails, what the run added or wrote over is put back as it was and the
 * script exits 1.
 */
const fs = require('fs');
const http = require('http');
const path = require('path');
const {spawn} = require('child_process');

const HOME = '/APPS/pkgs/jellyfin-moonfin';
const BACKUP_DIR = '/APPS/jellyfin-moonfin-backup';
const PORT = 8099;
const APP_URL = `http://127.0.0.1:${PORT}/`;

const SERVICES = '/APPS/pkgs/tv.vidaa.jsservice.basic/current/services';
const SERVICE_LIST = SERVICES + '/serviceList.json';
const SERVICE_ID = 'jellyfind';
const SERVICE_FILES = ['index.js', 'package.json'];
const APPINFO = '/APPS/websdk/Appinfo.json';
const APP_ID = 'jellyfin-moonfin';
// While this file is there the boot service leaves a stopped server stopped.
const STOPPED = '/tmp/jellyfind.stopped';
const LOG = '/tmp/jellyfind.log';
const START_TIMEOUT_MS = 5000;
const PROBE_TIMEOUT_MS = 1000;

const say = (msg) => console.log('[moonfin] ' + msg);

function backupOnce(file) {
	fs.mkdirSync(BACKUP_DIR, {recursive: true});
	const dest = path.join(BACKUP_DIR, path.basename(file) + '.orig');
	if (!fs.existsSync(dest)) {
		fs.copyFileSync(file, dest);
		say('backed up ' + file + ' -> ' + dest);
	}
}

// Replaces the file with one rename, keeping its owner and mode. The temporary
// file is named after this process, so two writers never share one.
function writeAtomic(file, text) {
	const st = fs.statSync(file);
	const tmp = path.join(path.dirname(file), '.' + path.basename(file) + '.moonfin-tmp-' + process.pid);
	let fd = null;
	try {
		fd = fs.openSync(tmp, 'w', st.mode & 0o7777);
		const buf = Buffer.from(text, 'utf8');
		let off = 0;
		while (off < buf.length) off += fs.writeSync(fd, buf, off, buf.length - off);
		fs.fsyncSync(fd);
		fs.closeSync(fd);
		fd = null;
		fs.chownSync(tmp, st.uid, st.gid);
		fs.chmodSync(tmp, st.mode & 0o7777);
		if (fs.readFileSync(tmp, 'utf8') !== text) throw new Error('temporary copy of ' + file + ' does not read back');
		fs.renameSync(tmp, file);
	} catch (e) {
		if (fd !== null) try { fs.closeSync(fd); } catch (_) {}
		try { fs.unlinkSync(tmp); } catch (_) {}
		throw e;
	}
	try {
		const dirFd = fs.openSync(path.dirname(file), 'r');
		try { fs.fsyncSync(dirFd); } finally { fs.closeSync(dirFd); }
	} catch (_) {}
}

function appEntry() {
	const icon = APP_URL + 'icon-130.png';
	return {
		Id: APP_ID, AppName: 'Jellyfin', Title: 'Jellyfin',
		URL: APP_URL, StartCommand: APP_URL,
		IconURL: icon, Icon_96: icon, Image: icon, Thumb: icon,
		Type: 'Browser', InstallTime: new Date().toISOString().split('T')[0],
		RunTimes: 0, StoreType: 'hisense', PreInstall: false
	};
}

function readAppInfo() {
	const list = JSON.parse(fs.readFileSync(APPINFO, 'utf8'));
	if (!list || !Array.isArray(list.AppInfo)) throw new Error('unexpected Appinfo.json shape');
	return list;
}

// The launcher opens StoreType 'hisense' (99) web apps in a 1920x1080 page and
// 'custom' ones in a 1280x720 one. Moonfin draws a fixed 1920x1080 page.
// Returns false when the entry was right already, else what it changed:
// {added: true}, or {storeType} with the value an entry had before.
function ensureAppEntry(log = say) {
	const list = readAppInfo();
	const existing = list.AppInfo.find((a) => a && a.Id === APP_ID);
	if (existing && existing.StoreType === 'hisense') return false;
	backupOnce(APPINFO);
	const change = existing ? {storeType: existing.StoreType} : {added: true};
	if (existing) existing.StoreType = 'hisense';
	else list.AppInfo.push(appEntry());
	writeAtomic(APPINFO, JSON.stringify(list));
	log((existing ? 'set StoreType of ' : 'added ') + 'the Jellyfin app entry in ' + APPINFO);
	return change;
}

function restoreStoreType(storeType) {
	const list = readAppInfo();
	const existing = list.AppInfo.find((a) => a && a.Id === APP_ID);
	if (!existing) return;
	if (storeType === undefined) delete existing.StoreType;
	else existing.StoreType = storeType;
	writeAtomic(APPINFO, JSON.stringify(list));
	say('put back the StoreType of the Jellyfin app entry');
}

function removeAppEntry() {
	const list = readAppInfo();
	const original = list.AppInfo;
	const kept = original.filter((a) => !(a && a.Id === APP_ID));
	if (kept.length === list.AppInfo.length) return;
	if (kept.length === 0) {
		// Never leave an empty registry; see the header comment.
		say('Jellyfin is the only app entry; leaving Appinfo.json untouched');
		return;
	}
	list.AppInfo = kept;
	writeAtomic(APPINFO, JSON.stringify(list));
	say('removed the Jellyfin app entry');
	// A later failure leaves the package installed. Restore its original tile
	// and position without undoing other changes the launcher may have made.
	return () => {
		const current = readAppInfo();
		if (current.AppInfo.some((a) => a && a.Id === APP_ID)) return;
		original.forEach((a, i) => {
			if (a && a.Id === APP_ID) current.AppInfo.splice(i, 0, a);
		});
		writeAtomic(APPINFO, JSON.stringify(current));
	};
}

function ownLike(targets, reference) {
	const st = fs.statSync(reference);
	for (const target of targets) fs.chownSync(target, st.uid, st.gid);
}

// Notes in `added` what wasn't there before, and keeps the service files it
// writes over, as it goes, for rollback(). A file that is there but can't be
// read stops the run before anything is changed, so rollback never takes one
// for a file that wasn't there.
function registerService(added = {}) {
	const dir = path.join(SERVICES, SERVICE_ID);
	if (!fs.existsSync(dir)) added.serviceDir = true;
	else {
		added.serviceFiles = SERVICE_FILES.map((f) => {
			try {
				return [f, fs.readFileSync(path.join(dir, f))];
			} catch (e) {
				if (e.code !== 'ENOENT') throw e;
				return [f, null];
			}
		});
	}
	fs.mkdirSync(dir, {recursive: true});
	for (const f of SERVICE_FILES) fs.copyFileSync(path.join(HOME, 'service', f), path.join(dir, f));
	ownLike([dir].concat(SERVICE_FILES.map((f) => path.join(dir, f))), SERVICES);
	fs.chmodSync(dir, 0o755);

	const list = readServiceList();
	if (!list.some((s) => s && s.id === SERVICE_ID)) {
		backupOnce(SERVICE_LIST);
		list.push({id: SERVICE_ID, autoStart: true, isKeepAlive: true});
		writeAtomic(SERVICE_LIST, JSON.stringify(list, null, 4) + '\n');
		added.serviceEntry = true;
		say('registered boot service ' + SERVICE_ID);
	}
}

function readServiceList() {
	const list = JSON.parse(fs.readFileSync(SERVICE_LIST, 'utf8'));
	if (!Array.isArray(list)) throw new Error('unexpected serviceList.json shape');
	return list;
}

function removeServiceEntry() {
	const list = readServiceList();
	const kept = list.filter((s) => !(s && s.id === SERVICE_ID));
	if (kept.length !== list.length) {
		writeAtomic(SERVICE_LIST, JSON.stringify(kept, null, 4) + '\n');
		say('unregistered boot service');
		return () => {
			const current = readServiceList();
			if (current.some((s) => s && s.id === SERVICE_ID)) return;
			list.forEach((s, i) => {
				if (s && s.id === SERVICE_ID) current.splice(i, 0, s);
			});
			writeAtomic(SERVICE_LIST, JSON.stringify(current, null, 4) + '\n');
		};
	}
}

function removeServiceDir() {
	fs.rmSync(path.join(SERVICES, SERVICE_ID), {recursive: true, force: true});
}

// Puts back the service files an install wrote over; one that wasn't there goes again.
function restoreServiceFiles(saved) {
	const dir = path.join(SERVICES, SERVICE_ID);
	for (const [f, bytes] of saved) {
		if (bytes) fs.writeFileSync(path.join(dir, f), bytes);
		else fs.rmSync(path.join(dir, f), {force: true});
	}
}

function unregisterService() {
	const restoreEntry = removeServiceEntry();
	try {
		removeServiceDir();
	} catch (e) {
		// rmSync can stop partway through. The package still has both files.
		if (restoreEntry) {
			try {
				const dir = path.join(SERVICES, SERVICE_ID);
				for (const f of SERVICE_FILES) {
					const target = path.join(dir, f);
					if (fs.existsSync(target)) continue;
					fs.copyFileSync(path.join(HOME, 'service', f), target);
					ownLike([target], SERVICES);
				}
			} finally {
				restoreEntry();
			}
		}
		throw e;
	}
}

function serverPids() {
	const pids = [];
	for (const p of fs.readdirSync('/proc')) {
		if (!/^\d+$/.test(p)) continue;
		try {
			const cmd = fs.readFileSync(`/proc/${p}/cmdline`, 'utf8');
			if (cmd.includes(HOME + '/serve.js')) pids.push(Number(p));
		} catch (_) {}
	}
	return pids;
}

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// A process that has ended keeps its /proc entry, without a command line, until
// its parent collects it, and this script doesn't get to that while it waits.
const running = (pid) => {
	try { return fs.readFileSync(`/proc/${pid}/cmdline`).length > 0; } catch (_) { return false; }
};

// /tmp is open to every user, so either name there could be somebody's link to
// another file. The marker is made as a new file each time, and the log is
// opened only when it is no link, so neither write goes through one.
function markStopped() {
	try { fs.unlinkSync(STOPPED); } catch (_) {}
	try { fs.writeFileSync(STOPPED, '', {flag: 'wx'}); } catch (_) {}
}

function clearStopped() {
	try { fs.unlinkSync(STOPPED); } catch (_) {}
}

function openLog() {
	const c = fs.constants;
	try { return fs.openSync(LOG, c.O_WRONLY | c.O_APPEND | c.O_CREAT | c.O_NOFOLLOW, 0o644); } catch (_) { return 'ignore'; }
}

// Signals the running servers and waits, up to five seconds, for them to let go of the port.
function stopServer() {
	markStopped();
	const pids = serverPids();
	for (const pid of pids) {
		try { process.kill(pid); say('stopped server pid ' + pid); } catch (_) {}
	}
	for (let waited = 0; waited < 5000 && pids.some(running); waited += 100) sleep(100);
	const left = pids.filter(running);
	if (left.length) throw new Error('server still running: ' + left.join(', '));
}

// Where "/" should redirect: the build the packager named, or any build when the package names none.
function isOurBuild(location) {
	let id = '';
	try { id = fs.readFileSync(HOME + '/build-id', 'utf8').trim(); } catch (_) {}
	return id ? location === `/b/${id}/` : /^\/b\/[^/]+\/$/.test(location);
}

// The Location a server on the port gives for "/", or '' when none answers with
// a redirect inside PROBE_TIMEOUT_MS, however slowly it sends what it does send.
const askServer = () => new Promise((resolve) => {
	let timer = null;
	let req = null;
	const done = (location) => {
		clearTimeout(timer);
		resolve(location);
		if (req) req.destroy();
	};
	req = http.get({host: '127.0.0.1', port: PORT, path: '/', agent: false}, (res) => {
		done(res.statusCode === 302 ? String(res.headers.location || '') : '');
	});
	req.on('error', () => done(''));
	timer = setTimeout(() => done(''), PROBE_TIMEOUT_MS);
});

// Check the packaged build before registering a tile at boot or after recovery.
// An unrelated listener on the port is not a successful start.
async function waitForBuild() {
	const deadline = Date.now() + START_TIMEOUT_MS;
	let location = await askServer();
	while (!isOurBuild(location) && Date.now() < deadline) {
		await new Promise((resolve) => setTimeout(resolve, 200));
		location = await askServer();
	}
	if (!isOurBuild(location)) throw new Error('the server did not come up on ' + APP_URL + '; see ' + LOG);
}

async function startServer() {
	stopServer();
	const out = openLog();
	try {
		const child = spawn(process.execPath, [HOME + '/serve.js', HOME + '/www', String(PORT)],
			{detached: true, stdio: ['ignore', out, out], env: process.env});
		child.on('error', (e) => say('could not start the server: ' + (e && e.message || e)));
		child.unref();
	} finally {
		if (typeof out === 'number') try { fs.closeSync(out); } catch (_) {}
	}
	await waitForBuild();
	clearStopped();
	say('server started on ' + APP_URL);
}

// Takes out what a failed install added. What was on the TV before it stays:
// a server the run never got to replacing is left running, and a boot service
// that was registered before may start its server again.
function rollback(added) {
	const undo = (what, fn) => {
		try { fn(); } catch (e) { say('could not undo ' + what + ': ' + (e && e.message || e)); }
	};
	if (added.server) {
		undo('the server start', stopServer);
		if (!added.serviceEntry) clearStopped();
	}
	if (added.serviceEntry) undo('the boot service entry', removeServiceEntry);
	if (added.serviceDir) undo('the boot service files', removeServiceDir);
	else if (added.serviceFiles) undo('the boot service files', () => restoreServiceFiles(added.serviceFiles));
	if (added.app && added.app.added) undo('the app entry', removeAppEntry);
	else if (added.app) undo('the app entry change', () => restoreStoreType(added.app.storeType));
}

async function install() {
	const added = {};
	try {
		registerService(added);
		added.app = ensureAppEntry();
		added.server = true;
		await startServer();
	} catch (e) {
		say('install failed; undoing it');
		rollback(added);
		throw e;
	}
	say('installed. Restart the TV once for the Jellyfin tile to appear.');
}

function uninstall() {
	let restoreApp;
	try {
		stopServer();
		restoreApp = removeAppEntry();
		unregisterService();
	} catch (e) {
		if (restoreApp) {
			try { restoreApp(); } catch (error) { say('could not restore the app entry: ' + error.message); }
		}
		// The package stays, so its boot service may bring the server back.
		clearStopped();
		throw e;
	}
	say('uninstalled. Backups of the original files stay in ' + BACKUP_DIR);
}

module.exports = {ensureAppEntry, waitForBuild};

if (require.main === module) {
	const run = {install, uninstall}[process.argv[2]];
	if (!run) { say('usage: setup.js install|uninstall'); process.exit(2); }
	Promise.resolve().then(run).catch((e) => {
		say('FAILED: ' + (e && e.stack || e));
		process.exit(1);
	});
}
