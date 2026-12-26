"use strict";
/* jellyfind: boot service for Moonfin ("Jellyfin") on Hisense VIDAA.
 *
 * Loaded at every boot by tv.vidaa.jsservice.basic's service manager
 * (serviceList.json -> autoStart), which runs as UhisPhoenix (uid 314).
 *
 * It does three things:
 *   1. starts the static file server (serve.js) as a detached child process,
 *      so a crash in it can never take the vendor service manager down, and
 *      starts it again if it dies or can't be started (at most MAX_RESTARTS
 *      times in RESTART_WINDOW_MS, never after a plain SIGTERM, which is how
 *      setup.js stops it on upgrade);
 *   2. looks at the port every WATCH_MS and starts the server when nothing
 *      listens there, which covers the server setup.js starts after an
 *      upgrade, since that one is no child of this service. setup.js leaves
 *      the file STOPPED while it has the server down on purpose, and nothing
 *      here starts a server while that file is there;
 *   3. makes sure the "Jellyfin" web-app entry is still in websdk/Appinfo.json.
 *
 * Everything is wrapped so that a failure here only means "no Jellyfin app",
 * never a broken TV.
 */
Object.defineProperty(exports, "__esModule", { value: true });

const CHA = "/APPS/pkgs/tv.vidaa.jsservice.basic/CHA";
try {
    require(CHA + "/node_modules/module-alias").addAlias("@sdk", CHA + "/lib");
} catch (_) {}
let BaseService;
try {
    BaseService = require("@sdk/baseService.js").BaseService;
} catch (e1) {
    try { BaseService = require(CHA + "/lib/baseService.js").BaseService; } catch (e2) {}
}
if (typeof BaseService !== "function") throw new Error("BaseService unavailable");

const fs = require("fs");
const { spawn } = require("child_process");

const HOME = "/APPS/pkgs/jellyfin-moonfin";
const PORT = 8099;
const LOG = "/tmp/jellyfind.log";
const STOPPED = "/tmp/jellyfind.stopped";
const MAX_RESTARTS = 5;
const RESTART_WINDOW_MS = 10 * 60 * 1000;
const WATCH_MS = 30 * 1000;
const restarts = [];
let restartTimer = null;
let gaveUp = false;
let watching = false;

function log(msg) {
    try { fs.appendFileSync(LOG, new Date().toISOString() + " " + msg + "\n"); } catch (_) {}
}

function listening(port) {
    const hex = port.toString(16).toUpperCase().padStart(4, "0");
    try {
        for (const line of fs.readFileSync("/proc/net/tcp", "utf8").split("\n")) {
            const f = line.trim().split(/\s+/);
            if (f.length > 3 && f[1] && f[1].split(":")[1] === hex && f[3] === "0A") return true;
        }
    } catch (_) {}
    return false;
}

/* Only the root package hook can request a stop. A link or another user's
 * file in shared temporary storage must not disable crash recovery. */
function mayStart() {
    try {
        const marker = fs.lstatSync(STOPPED);
        if (marker.uid === 0 && marker.isFile() && marker.nlink === 1 && marker.size === 0) return false;
    } catch (e) {
        if (e.code !== "ENOENT") throw e;
    }
    return fs.existsSync(HOME + "/serve.js");
}

/* Starts the server again after a pause that grows with each try. Once it has
 * been started MAX_RESTARTS times in RESTART_WINDOW_MS it is left alone until
 * the next boot. */
function scheduleRestart() {
    if (restartTimer || gaveUp) return;
    const now = Date.now();
    while (restarts.length && now - restarts[0] > RESTART_WINDOW_MS) restarts.shift();
    if (restarts.length >= MAX_RESTARTS) {
        gaveUp = true;
        log("server keeps dying; not restarting it again");
        return;
    }
    restarts.push(now);
    restartTimer = setTimeout(() => {
        restartTimer = null;
        try { startServer(); } catch (e) { log("restart error: " + e); }
    }, 2000 * restarts.length);
    restartTimer.unref();
}

/* Asks mayStart() itself: a restart is set up seconds before it runs, and
 * setup.js may have stopped the server in between. */
function startServer() {
    if (!mayStart()) { log("server left stopped: setup.js has it down, or the package is gone"); return; }
    if (listening(PORT)) { ensureAppEntry(); return; }
    let out = "ignore";
    try { out = fs.openSync(LOG, "a"); } catch (_) {}
    let child;
    try {
        child = spawn(process.execPath, [HOME + "/serve.js", HOME + "/www", String(PORT)], {
            detached: true,
            stdio: ["ignore", out, out],
            env: Object.assign({}, process.env, {
                LD_LIBRARY_PATH: "/lib:/usr/local/lib:/basic/lib:/3rd/lib:/vendor/lib:/vendor/lib/utopia"
            })
        });
    } finally {
        /* The child holds its own copy of the log by now. */
        if (typeof out === "number") try { fs.closeSync(out); } catch (_) {}
    }
    /* A child that can't be started raises "error", and may raise "exit" too. */
    let ended = false;
    const end = (msg, retry) => {
        if (ended) return;
        ended = true;
        log(msg);
        if (retry) scheduleRestart();
    };
    child.on("error", (e) => end("server spawn error: " + e, true));
    child.on("exit", (code, signal) => end(
        "server pid=" + child.pid + " exited code=" + code + " signal=" + signal, signal !== "SIGTERM"));
    child.unref();
    if (child.pid) log("server started pid=" + child.pid);
    /* setup.js writes its marker before it looks for servers to stop. One
     * written since the check above is there by now, and setup.js may have
     * looked before this server existed, so the server is ended here. */
    if (child.pid && !mayStart()) {
        log("server pid=" + child.pid + " ended again: setup.js stopped the server meanwhile");
        try { child.kill(); } catch (_) {}
    } else if (child.pid) {
        ensureAppEntry();
    }
}

function watchServer() {
    if (watching) return;
    watching = true;
    setInterval(() => {
        try {
            if (restartTimer || gaveUp || listening(PORT) || !mayStart()) return;
            log("nothing listening on " + PORT + "; starting the server");
            scheduleRestart();
        } catch (e) { log("watch error: " + e); }
    }, WATCH_MS).unref();
}

// Never delay the vendor service manager while the detached server starts.
async function ensureAppEntry() {
    try {
        const setup = require(HOME + "/setup.js");
        await setup.waitForBuild();
        if (mayStart()) setup.ensureAppEntry(log);
    } catch (e) {
        log("app entry check failed: " + e);
    }
}

class Jellyfind extends BaseService {
    constructor(entry) { super(entry); }
    async start() {
        /* serviceManager awaits 'started' before starting later services. */
        await super.start();
        log("jellyfind start pid=" + process.pid + " uid=" + process.getuid());
        try { startServer(); } catch (e) { log("start error: " + e); }
        watchServer();
    }
}
module.exports = Jellyfind;
