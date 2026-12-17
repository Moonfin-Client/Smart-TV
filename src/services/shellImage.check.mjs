import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'

const srcDir = join(dirname(fileURLToPath(import.meta.url)), '..')
registerHooks({
	resolve(spec, ctx, next) {
		if (spec === '@moonfin/platform-vega/bridge') return { url: pathToFileURL(join(srcDir, 'platform/vega/bridge.js')).href, shortCircuit: true }
		if (spec === '@moonfin/platform-xbox/bridge') return { url: pathToFileURL(join(srcDir, 'platform/xbox/bridge.js')).href, shortCircuit: true }
		if ((spec.startsWith('.') || spec.startsWith('file:')) && !/\.(m?js|json)$/.test(spec)) spec += '.js'
		return next(spec, ctx)
	}
})

const run = async () => {
	// Test Vega shell image fetch via window.__MOONFIN_VEGA__ + ReactNativeWebView.
	const listeners = new Map()
	const sent = []
	let nextAnswer = null

	globalThis.window = {
		__MOONFIN_VEGA__: {v: 1},
		location: {protocol: 'file:'},
		addEventListener (type, fn) {
			if (!listeners.has(type)) listeners.set(type, new Set())
			listeners.get(type).add(fn)
		},
		removeEventListener (type, fn) {
			listeners.get(type)?.delete(fn)
		},
		dispatchEvent (event) {
			for (const fn of listeners.get(event.type) || []) fn(event)
		},
		ReactNativeWebView: {
			postMessage (raw) {
				const msg = JSON.parse(raw)
				sent.push(msg)
				if (msg.type === 'HTTP_REQUEST' && nextAnswer) {
					const answer = nextAnswer(msg.payload)
					queueMicrotask(() => {
						globalThis.window.dispatchEvent({
							type: 'moonfin:vega',
							detail: {v: 1, type: 'HTTP_RESPONSE', payload: {id: msg.payload.id, ...answer}}
						})
					})
				}
			}
		}
	}
	globalThis.document = {}
	globalThis.localStorage = {getItem: () => null, setItem: () => {}, removeItem: () => {}}

	const {fetchImageThroughShell} = await import('./secureFetch.js')

	// 1. Returns a PNG data URL for Silo's preset farm-animal avatar.
	nextAnswer = () => ({status: 200, headers: {'content-type': 'image/png'}, body: 'iVBORw=='})
	const png = await fetchImageThroughShell('http://silo.local/profile-avatars/farm-cow.png')
	assert.equal(png, 'data:image/png;base64,iVBORw==')
	assert.equal(sent.at(-1).payload.binary, true)

	// 2. Strips charset from content-type and handles SVG avatars.
	nextAnswer = () => ({status: 200, headers: {'content-type': 'image/svg+xml; charset=utf-8'}, body: 'PHN2Zz48L3N2Zz4='})
	const svg = await fetchImageThroughShell('http://silo.local/profile-avatars/avatar-1.svg')
	assert.equal(svg, 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')

	// 3. Rejects text/html SPA fallback responses even on HTTP 200.
	nextAnswer = () => ({status: 200, headers: {'content-type': 'text/html; charset=utf-8'}, body: 'PGh0bWw+PC9odG1sPg=='})
	const html = await fetchImageThroughShell('http://silo.local/profile-avatars/missing.png')
	assert.equal(html, null)

	// 4. Infers image MIME from extension when server sends application/octet-stream.
	nextAnswer = () => ({status: 200, headers: {'content-type': 'application/octet-stream'}, body: 'iVBORw=='})
	const octet = await fetchImageThroughShell('http://silo.local/profile-avatars/farm-pig.png#v=123')
	assert.equal(octet, 'data:image/png;base64,iVBORw==')

	// 5. Deduplicates concurrent requests for the same URL.
	const beforeCount = sent.length
	nextAnswer = () => ({status: 200, headers: {'content-type': 'image/png'}, body: 'iVBORw=='})
	const [a, b] = await Promise.all([
		fetchImageThroughShell('http://silo.local/profile-avatars/farm-duck.png'),
		fetchImageThroughShell('http://silo.local/profile-avatars/farm-duck.png')
	])
	assert.equal(a, 'data:image/png;base64,iVBORw==')
	assert.equal(b, 'data:image/png;base64,iVBORw==')
	assert.equal(sent.length - beforeCount, 1)

	// 6. Ignores non-http(s) URLs without calling the shell.
	const beforeLocal = sent.length
	assert.equal(await fetchImageThroughShell('data:image/png;base64,iVBORw=='), null)
	assert.equal(await fetchImageThroughShell('file:///pkg/assets/icon.png'), null)
	assert.equal(sent.length, beforeLocal)

	// 7. Returns null on non-2xx responses.
	nextAnswer = () => ({status: 404, headers: {'content-type': 'text/plain'}, body: 'Tm90IEZvdW5k'})
	assert.equal(await fetchImageThroughShell('http://silo.local/profile-avatars/gone.png'), null)

	// 8. Verify ImageTexture.loadImage falls back to stage.fetchImageThroughShell on CORS error.
	const {ImageTexture} = await import('../../node_modules/@solidtv/renderer/dist/src/core/textures/ImageTexture.js')
	let decodedBlob = null
	let shellCalls = 0
	const fakeStage = {
		fetchImageThroughShell: async (url) => {
			shellCalls++
			return url === 'http://silo.local/profile-avatars/farm-cow.png' ? 'data:image/png;base64,iVBORw==' : null
		}
	}
	const tex = new ImageTexture({
		stage: fakeStage,
		platform: {},
		hasCreateImageBitmap: true,
		hasWorker: true,
		imageWorkerManager: {
			isAvailable: () => true,
			getImage: async () => { throw new Error('Network error occurred while trying to fetch the image.') }
		}
	}, {
		src: 'http://silo.local/profile-avatars/farm-cow.png',
		premultiplyAlpha: true,
		sx: null, sy: null, sw: null, sh: null
	})
	tex.createImageBitmap = async (blob) => {
		decodedBlob = blob
		return {data: 'fake-bitmap', premultiplyAlpha: true}
	}
	const result = await tex.loadImage('http://silo.local/profile-avatars/farm-cow.png')
	assert.equal(shellCalls, 1)
	assert.equal(result.data, 'fake-bitmap')
	assert.equal(decodedBlob.type, 'image/png')
	assert.equal(decodedBlob.size, 4)

	// 8b. Verify extensionless / fragmented SVG returned via loadImage routes to loadSvg (not createImageBitmap).
	const origImage = globalThis.Image
	const origDocument = globalThis.document
	let svgImgSrc = null
	globalThis.Image = class FakeImage {
		set src (v) {
			svgImgSrc = v
			this.naturalWidth = 64
			this.naturalHeight = 64
			queueMicrotask(() => this.onload?.())
		}
	}
	globalThis.document = {
		createElement: () => ({
			width: 0,
			height: 0,
			getContext: () => ({ drawImage () {}, getImageData: () => ({ data: new Uint8ClampedArray(4) }) })
		})
	}
	const svgTex = new ImageTexture({
		stage: { fetchImageThroughShell: async () => 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' },
		platform: {},
		pixelRatio: 1,
		hasCreateImageBitmap: true,
		hasWorker: true,
		imageWorkerManager: {
			isAvailable: () => true,
			getImage: async () => { throw new Error('Network error') }
		}
	}, {
		src: 'http://silo.local/avatar#v=1',
		premultiplyAlpha: true,
		w: 64, h: 64, sx: null, sy: null, sw: null, sh: null
	})
	const svgRes = await svgTex.loadImage('http://silo.local/avatar#v=1')
	assert.equal(svgImgSrc, 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')
	assert.ok(svgRes.data)
	globalThis.Image = origImage
	globalThis.document = origDocument

	// 9. Verify Xbox shell bridge passes binary: true and decodes the response.
	delete globalThis.window.__MOONFIN_VEGA__
	globalThis.window.__MOONFIN_XBOX__ = {v: 1}
	const xboxSent = []
	globalThis.window.chrome = {
		webview: {
			postMessage (raw) {
				const msg = JSON.parse(raw)
				xboxSent.push(msg)
				if (msg.type === 'HTTP_REQUEST') {
					queueMicrotask(() => {
						globalThis.window.dispatchEvent({
							type: 'moonfin:xbox',
							detail: {
								v: 1,
								type: 'HTTP_RESPONSE',
								payload: {id: msg.payload.id, status: 200, headers: {'content-type': 'image/png'}, body: 'iVBORw=='}
							}
						})
					})
				}
			}
		}
	}
	const xboxPng = await fetchImageThroughShell('http://silo.local/profile-avatars/farm-chicken.png')
	assert.equal(xboxPng, 'data:image/png;base64,iVBORw==')
	assert.equal(xboxSent.at(-1).payload.binary, true)

	console.log('shellImage.check.mjs passed')
}

run().catch((err) => {
	console.error(err)
	process.exit(1)
})
