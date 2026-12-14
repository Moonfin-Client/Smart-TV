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
 */
const fs = require('fs');
const path = require('path');
const {execSync} = require('child_process');

const HOME = '/APPS/pkgs/jellyfin-moonfin';
const BACKUP_DIR = '/APPS/jellyfin-moonfin-backup';
const PORT = 8099;
const APP_URL = `http://127.0.0.1:${PORT}/`;

const SERVICES = '/APPS/pkgs/tv.vidaa.jsservice.basic/current/services';
const SERVICE_LIST = SERVICES + '/serviceList.json';
const SERVICE_ID = 'jellyfind';
const APPINFO = '/APPS/websdk/Appinfo.json';
const APP_ID = 'jellyfin-moonfin';

const say = (msg) => console.log('[moonfin] ' + msg);

function backupOnce(file) {
	fs.mkdirSync(BACKUP_DIR, {recursive: true});
	const dest = path.join(BACKUP_DIR, path.basename(file) + '.orig');
	if (!fs.existsSync(dest)) {
		fs.copyFileSync(file, dest);
		say('backed up ' + file + ' -> ' + dest);
	}
}

// Replaces the file with one rename, keeping its owner and mode.
function writeAtomic(file, text) {
	const st = fs.statSync(file);
	const tmp = path.join(path.dirname(file), '.' + path.basename(file) + '.moonfin-tmp');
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
function ensureAppEntry(log = say) {
	const list = readAppInfo();
	const existing = list.AppInfo.find((a) => a && a.Id === APP_ID);
	if (existing && existing.StoreType === 'hisense') return false;
	backupOnce(APPINFO);
	if (existing) existing.StoreType = 'hisense';
	else list.AppInfo.push(appEntry());
	writeAtomic(APPINFO, JSON.stringify(list));
	log((existing ? 'set StoreType of ' : 'added ') + 'the Jellyfin app entry in ' + APPINFO);
	return true;
}

function removeAppEntry() {
	const list = readAppInfo();
	const kept = list.AppInfo.filter((a) => !(a && a.Id === APP_ID));
	if (kept.length === list.AppInfo.length) return;
	if (kept.length === 0) {
		// Never leave an empty registry; see the header comment.
		say('Jellyfin is the only app entry; leaving Appinfo.json untouched');
		return;
	}
	list.AppInfo = kept;
	writeAtomic(APPINFO, JSON.stringify(list));
	say('removed the Jellyfin app entry');
}

function ownLike(target, reference) {
	const st = fs.statSync(reference);
	execSync(`chown -R ${st.uid}:${st.gid} ${JSON.stringify(target)}`);
}

function registerService() {
	const dir = path.join(SERVICES, SERVICE_ID);
	fs.mkdirSync(dir, {recursive: true});
	for (const f of ['index.js', 'package.json']) {
		fs.copyFileSync(path.join(HOME, 'service', f), path.join(dir, f));
	}
	ownLike(dir, SERVICES);
	fs.chmodSync(dir, 0o755);

	const list = JSON.parse(fs.readFileSync(SERVICE_LIST, 'utf8'));
	if (!Array.isArray(list)) throw new Error('unexpected serviceList.json shape');
	if (!list.some((s) => s && s.id === SERVICE_ID)) {
		backupOnce(SERVICE_LIST);
		list.push({id: SERVICE_ID, autoStart: true, isKeepAlive: true});
		writeAtomic(SERVICE_LIST, JSON.stringify(list, null, 4) + '\n');
		say('registered boot service ' + SERVICE_ID);
	}
}

function unregisterService() {
	const list = JSON.parse(fs.readFileSync(SERVICE_LIST, 'utf8'));
	if (!Array.isArray(list)) throw new Error('unexpected serviceList.json shape');
	const kept = list.filter((s) => !(s && s.id === SERVICE_ID));
	if (kept.length !== list.length) {
		writeAtomic(SERVICE_LIST, JSON.stringify(kept, null, 4) + '\n');
		say('unregistered boot service');
	}
	fs.rmSync(path.join(SERVICES, SERVICE_ID), {recursive: true, force: true});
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

// Signals the running servers and waits, up to five seconds, for them to let go of the port.
function stopServer() {
	const pids = serverPids();
	for (const pid of pids) {
		try { process.kill(pid); say('stopped server pid ' + pid); } catch (_) {}
	}
	for (let waited = 0; waited < 5000 && pids.some((pid) => fs.existsSync('/proc/' + pid)); waited += 100) sleep(100);
	const left = pids.filter((pid) => fs.existsSync('/proc/' + pid));
	if (left.length) throw new Error('server still running: ' + left.join(', '));
}

function startServer() {
	stopServer();
	execSync(`/usr/local/bin/busybox setsid ${JSON.stringify(process.execPath)} ${HOME}/serve.js ${HOME}/www ${PORT} ` +
		'>>/tmp/jellyfind.log 2>&1 </dev/null &', {shell: '/bin/sh', env: process.env});
	say('server started on ' + APP_URL);
}

function install() {
	registerService();
	ensureAppEntry();
	startServer();
	say('installed. Restart the TV once for the Jellyfin tile to appear.');
}

function uninstall() {
	stopServer();
	unregisterService();
	removeAppEntry();
	say('uninstalled. Backups of the original files stay in ' + BACKUP_DIR);
}

module.exports = {ensureAppEntry};

if (require.main === module) {
	const cmd = process.argv[2];
	try {
		if (cmd === 'install') install();
		else if (cmd === 'uninstall') uninstall();
		else { say('usage: setup.js install|uninstall'); process.exit(2); }
	} catch (e) {
		say('FAILED: ' + (e && e.stack || e));
		process.exit(1);
	}
}
