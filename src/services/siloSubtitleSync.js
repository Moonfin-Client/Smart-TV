// Silo lines a subtitle up with the audio itself (GET/POST /api/v2/subtitles/{file}/sync/{key}) and puts back its
// original timing (PUT .../timing). It rewrites the cue times wherever it serves the subtitle, so the app only starts
// and follows the job, then loads the track again. The key is the plan inventory's `sync_key`; the file's own
// (embedded) tracks have none.

import {keptReads} from './siloItems';

const STATUS_TTL = 60 * 1000;

const OFF = {state: 'unsupported', allowed: false, external: false};

/** Whether Silo syncs the track with this key for the acting profile. Sidecar (`external-…`) keys need `external`. */
export const siloCanSyncKey = (status, key) =>
	!!status && status.allowed === true && status.state === 'available' &&
	typeof key === 'string' && !!key && (status.external === true || !key.startsWith('external-'));

const timingOf = (raw) => ({
	offsetMs: typeof raw?.offset_ms === 'number' ? Math.round(raw.offset_ms) : 0,
	scale: typeof raw?.scale === 'number' ? raw.scale : 1
});

export const siloTimingIsOriginal = (timing) => !timing || (timing.offsetMs === 0 && timing.scale === 1);

const jobOf = (raw) => (raw && typeof raw === 'object' ? {
	id: raw.id == null ? '' : String(raw.id),
	status: typeof raw.status === 'string' ? raw.status : '',
	phase: typeof raw.phase === 'string' ? raw.phase : null,
	progress: typeof raw.progress === 'number' ? raw.progress : null,
	failure: typeof raw.failure === 'string' ? raw.failure : null,
	result: raw.result ? timingOf(raw.result) : null
} : null);

export const siloSyncJobActive = (job) => !!job && (job.status === 'pending' || job.status === 'running');

const stateOf = (answer) => {
	const subtitle = answer?.data?.subtitle;
	if (!subtitle || typeof subtitle !== 'object') throw new Error('Silo sent no subtitle sync state');
	return {
		key: typeof subtitle.key === 'string' ? subtitle.key : '',
		timing: timingOf(subtitle.timing),
		job: jobOf(subtitle.sync),
		etag: answer.headers?.get?.('etag') || null
	};
};

const syncPath = (fileId, key) => `/api/v2/subtitles/${encodeURIComponent(fileId)}/sync/${encodeURIComponent(key)}`;

/** `scope()` names the server and profile, since the status says what the acting profile may do. */
export const createSiloSubtitleSync = ({call, scope}) => {
	const statuses = keptReads(STATUS_TTL, 8);

	const read = async (fileId, key) => stateOf(await call(syncPath(fileId, key), {raw: true}));

	return {
		// 404 and 503 are a Silo without sync, kept like an answer. Any other failure is asked again next time.
		siloSubtitleSyncStatus: () => statuses.get(scope(), async () => {
			try {
				const answer = await call('/api/v2/subtitles/sync/status');
				return answer && typeof answer === 'object' ? {
					state: typeof answer.state === 'string' ? answer.state : '',
					allowed: answer.allowed === true,
					external: answer.external === true
				} : OFF;
			} catch (err) {
				if (err?.status === 404 || err?.status === 503) return OFF;
				throw err;
			}
		}),
		forgetSiloSubtitleSyncStatus: () => statuses.forget(),
		getSiloSubtitleSync: read,
		// Silo answers 202 with the job, or the one already running for the track.
		startSiloSubtitleSync: async (fileId, key) => stateOf(await call(syncPath(fileId, key), {method: 'POST', raw: true})),
		// The timing changes only against the version read. A stale or missing one is read again, once.
		resetSiloSubtitleTiming: async (fileId, key, etag) => {
			let validator = etag || (await read(fileId, key)).etag;
			for (let attempt = 0; ; attempt++) {
				try {
					return stateOf(await call(`${syncPath(fileId, key)}/timing`, {
						method: 'PUT',
						raw: true,
						body: {offset_ms: 0, scale: 1},
						headers: validator ? {'If-Match': validator} : undefined
					}));
				} catch (err) {
					if (attempt > 0 || (err?.status !== 412 && err?.status !== 428)) throw err;
					validator = (await read(fileId, key)).etag;
				}
			}
		}
	};
};
