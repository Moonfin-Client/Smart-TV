/* global globalThis */
import {httpRequest} from '../src/httpRequest';

const headersOf = (entries: Record<string, string>) => ({
	get: (name: string) => entries[name.toLowerCase()] ?? null,
	forEach: (cb: (value: string, key: string) => void) => {
		for (const [k, v] of Object.entries(entries)) cb(v, k);
	}
});

describe('httpRequest', () => {
	afterEach(() => jest.restoreAllMocks());

	it('returns text bodies when binary is not set', async () => {
		jest.spyOn(globalThis, 'fetch').mockResolvedValue({
			status: 200,
			headers: headersOf({'content-type': 'application/json'}),
			text: () => Promise.resolve('{"ok":true}')
		} as never);
		await expect(httpRequest({
			id: 1,
			url: 'http://silo.local/api',
			method: 'GET',
			headers: {},
			body: null,
			timeoutMs: 5000
		})).resolves.toEqual({
			id: 1,
			status: 200,
			headers: {'content-type': 'application/json'},
			body: '{"ok":true}'
		});
	});

	it('base64-encodes binary responses', async () => {
		const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer;
		jest.spyOn(globalThis, 'fetch').mockResolvedValue({
			status: 200,
			headers: headersOf({'content-type': 'image/png'}),
			arrayBuffer: () => Promise.resolve(pngBytes)
		} as never);
		await expect(httpRequest({
			id: 2,
			url: 'http://silo.local/profile-avatars/farm-cow.png',
			method: 'GET',
			headers: {},
			body: null,
			timeoutMs: 5000,
			binary: true
		})).resolves.toEqual({
			id: 2,
			status: 200,
			headers: {'content-type': 'image/png'},
			body: 'iVBORw=='
		});
	});

	it('rejects oversized binary responses', async () => {
		jest.spyOn(globalThis, 'fetch').mockResolvedValue({
			status: 200,
			headers: headersOf({'content-type': 'image/png', 'content-length': String(17 * 1024 * 1024)}),
			arrayBuffer: () => Promise.resolve(new ArrayBuffer(0))
		} as never);
		await expect(httpRequest({
			id: 3,
			url: 'http://silo.local/profile-avatars/huge.png',
			method: 'GET',
			headers: {},
			body: null,
			timeoutMs: 5000,
			binary: true
		})).resolves.toEqual({id: 3, status: 0, body: ''});
	});

	it('base64-encodes binary responses via FileReader when blob is available', async () => {
		const origFileReader = (globalThis as Record<string, unknown>).FileReader;
		class FakeFileReader {
			result: string | null = null;
			onloadend: (() => void) | null = null;
			readAsDataURL () {
				this.result = 'data:image/png;base64,iVBORw==';
				this.onloadend?.();
			}
		}
		(globalThis as Record<string, unknown>).FileReader = FakeFileReader;
		try {
			jest.spyOn(globalThis, 'fetch').mockResolvedValue({
				status: 200,
				headers: headersOf({'content-type': 'image/png'}),
				blob: () => Promise.resolve({size: 4})
			} as never);
			await expect(httpRequest({
				id: 5,
				url: 'http://silo.local/profile-avatars/farm-pig.png',
				method: 'GET',
				headers: {},
				body: null,
				timeoutMs: 5000,
				binary: true
			})).resolves.toEqual({
				id: 5,
				status: 200,
				headers: {'content-type': 'image/png'},
				body: 'iVBORw=='
			});
		} finally {
			(globalThis as Record<string, unknown>).FileReader = origFileReader;
		}
	});

	it('refuses non-http URLs without fetching', async () => {
		const spy = jest.spyOn(globalThis, 'fetch');
		await expect(httpRequest({
			id: 4,
			url: 'file:///pkg/assets/index.html',
			method: 'GET',
			headers: {},
			body: null,
			timeoutMs: 5000,
			binary: true
		})).resolves.toEqual({id: 4, status: 0, body: ''});
		expect(spy).not.toHaveBeenCalled();
	});
});
