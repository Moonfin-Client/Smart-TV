// Find Jellyfin on the TV's own private IPv4 /24. No external ICE servers,
// supplied hostnames, redirects, cookies or credentials. LAN data stays in memory.
function findLocalJellyfin(options) {
    var running = true, peer, preparing = true;
    var timers = [], active = [], next = 0, checked = 0, matches = 0;
    var ids = Object.create(null);
    var prefix, self, total = 253, width = 20;
    var limit = options.extended ? 850 : 500;

    function report(state) {
        if (options.onProgress) options.onProgress({state: state, checked: checked, matches: matches});
    }
    function closePeer() {
        if (!peer) return;
        peer.onicecandidate = null;
        try { peer.close(); } catch (_) {}
        peer = null;
    }
    function finish(state) {
        if (!running) return;
        running = false;
        timers.forEach(function (id) { clearTimeout(id); });
        closePeer();
        active.slice().forEach(function (job) { job.stop(); });
        if (state) {
            report(state);
            options.onDone();
        }
    }
    function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
    function privateHost(value) {
        var ip = String(value || '').trim().split('.');
        if (ip.length !== 4 || !ip.every(function (s) {
            return /^(0|[1-9]\d{0,2})$/.test(s) && +s < 256;
        })) return null;
        if (!(+ip[0] === 10 || (+ip[0] === 172 && +ip[1] >= 16 && +ip[1] <= 31) ||
            (+ip[0] === 192 && +ip[1] === 168))) return null;
        return +ip[3] > 0 && +ip[3] < 255 ? ip : null;
    }
    function accept(text, base) {
        if (!running || typeof text !== 'string' || text.length > 16384) return;
        var data;
        try { data = JSON.parse(text); } catch (_) { return; }
        if (!data || data.ProductName !== 'Jellyfin Server' ||
            typeof data.Id !== 'string' || !/^[a-z0-9._-]{1,128}$/i.test(data.Id) || ids[data.Id]) return;
        ids[data.Id] = true;
        var name = typeof data.ServerName === 'string'
            ? data.ServerName.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 100) : '';
        matches++;
        options.onFound({id: data.Id, name: name || 'Jellyfin', address: base, serverType: 'jellyfin',
            version: typeof data.Version === 'string' ? data.Version.slice(0, 64) : ''}, data.LocalAddress);
    }
    function launch(index) {
        var part = index + 1;
        if (part >= self) part++;
        var base = 'http://' + prefix + part + ':8096';
        var url = base + '/System/Info/Public';
        var controller, timer, job = {stop: stop};
        try { controller = new window.AbortController(); } catch (_) { finish('unsupported'); return; }
        function stop() {
            if (!job) return;
            clearTimeout(timer);
            active.splice(active.indexOf(job), 1);
            job = null;
            try { controller.abort(); } catch (_) {}
            if (!running) return;
            checked++;
            if (checked % width === 0) report('searching');
            if (checked === total) finish('complete');
            else pump();
        }
        active.push(job);
        timer = setTimeout(stop, limit);
        Promise.resolve().then(function () {
            if (!job) return;
            return window.fetch(url, {signal: controller.signal, credentials: 'omit', cache: 'no-store',
                mode: 'cors', redirect: 'error', referrerPolicy: 'no-referrer'});
        }).then(function (r) {
            if (!job || !r || r.status !== 200 || r.redirected || (r.url && r.url !== url)) return;
            if (r.headers && Number(r.headers.get('Content-Length')) > 16384) return;
            return r.text();
        }).then(function (text) {
            if (job) accept(text, base);
        }).then(stop, stop);
    }
    function pump() {
        while (running && active.length < width && next < total) launch(next++);
    }
    function begin(ip) {
        if (!running || !preparing || !ip) return;
        preparing = false;
        closePeer();
        prefix = ip.slice(0, 3).join('.') + '.';
        self = +ip[3];
        report('searching');
        later(function () { finish('deadline'); }, Math.ceil(total / width) * limit + 1000);
        pump();
    }
    function start() {
        if (!running) return;
        if (!window.fetch || typeof window.AbortController !== 'function') return finish('unsupported');
        report('locating');
        var ip;
        try {
            if (typeof window.Hisense_GetIPAddress === 'function') ip = privateHost(window.Hisense_GetIPAddress());
        } catch (_) {}
        if (ip) return begin(ip);
        var Peer = window.RTCPeerConnection || window.webkitRTCPeerConnection;
        if (!Peer) return finish('unavailable');
        later(function () { if (preparing) finish('unavailable'); }, 1000);
        try {
            peer = new Peer({iceServers: []});
            peer.createDataChannel('local');
            peer.onicecandidate = function (event) {
                if (!running || !preparing) return;
                var c = event && event.candidate;
                if (!c) return finish('unavailable');
                var parts = String(c.candidate || '').split(/\s+/);
                if (parts[6] === 'typ' && parts[7] === 'host') begin(privateHost(parts[4]));
            };
            peer.createOffer().then(function (offer) {
                if (peer && running) return peer.setLocalDescription(offer);
            }).catch(function () { if (preparing) finish('unavailable'); });
        } catch (_) { finish('unavailable'); }
    }
    // Return the cancellation callback before making even a synchronous report.
    Promise.resolve().then(start);
    return function () { finish(); };
}


export {findLocalJellyfin};
