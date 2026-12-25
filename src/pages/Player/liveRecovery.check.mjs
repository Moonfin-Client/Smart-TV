// node src/pages/Player/liveRecovery.check.mjs
import assert from 'node:assert/strict'
import { createLiveRecovery } from './liveRecovery.js'

// A clock the check moves by hand. Attempts are logged with when they ran.
const rig = ({ direct = false } = {}) => {
	let clock = 0
	let timers = []
	const log = []
	const live = createLiveRecovery({
		reResolve: async (route) => void log.push(`${clock} resolve${route.disableDirectPlay ? ' served' : ''}`),
		reload: async () => void log.push(`${clock} reload`),
		release: async () => {},
		onLost: () => log.push(`${clock} lost`),
		onStatus: () => {},
		isDirectPlay: () => direct,
		now: () => clock,
		setTimer: (fn, ms) => {
			const timer = { fn, at: clock + ms }
			timers.push(timer)
			return timer
		},
		clearTimer: (timer) => (timers = timers.filter((t) => t !== timer)),
	})
	const settle = async () => {
		for (let i = 0; i < 10; i++) await null
	}
	const pass = async (ms) => {
		const end = clock + ms
		for (;;) {
			const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0]
			if (!next) break
			clock = next.at
			timers = timers.filter((t) => t !== next)
			next.fn()
			await settle()
		}
		clock = end
	}
	const fail = async (trigger) => {
		live.recover(trigger)
		await settle()
	}
	return { live, log, pass, fail }
}

// A channel that won't start is closed and opened again at once, then 2 s apart, and given up after three.
{
	const { live, log, pass, fail } = rig()
	live.tuned()
	await pass(400)
	await fail('start-error')
	for (let i = 0; i < 3; i++) {
		await pass(300)
		await fail('start-error')
		await pass(1700)
	}
	assert.deepEqual(log, ['400 resolve', '2400 resolve', '4400 resolve served', '6400 lost'])
}

// One that starts on the second go is left alone.
{
	const { live, log, pass, fail } = rig()
	live.tuned()
	await fail('start-error')
	await pass(300)
	live.update({ playing: true, buffering: false })
	await pass(60000)
	assert.deepEqual(log, ['0 resolve'])
}

// A viewer who leaves meanwhile drops the held one.
{
	const { live, log, pass, fail } = rig()
	live.tuned()
	await fail('start-error')
	await fail('start-error')
	live.abandon('the viewer left')
	await pass(60000)
	assert.deepEqual(log, ['0 resolve'])
}

// A stream that breaks while it plays still opens again as it was, with the long gaps.
{
	const { live, log, pass, fail } = rig()
	live.tuned()
	live.update({ playing: true, buffering: false })
	await pass(1000)
	await fail('source-error')
	await fail('source-error')
	await pass(12000)
	assert.deepEqual(log, ['1000 reload', '11000 reload'])
}
console.log('liveRecovery ok')
