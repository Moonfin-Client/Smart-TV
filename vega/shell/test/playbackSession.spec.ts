/* global globalThis */
import {sendStopReport, setPlaybackSession, stopInBackground} from '../src/playbackSession';

const at = (seconds: number) => ({stopUrl: 'http://server/stopped', headers: {}, body: String(seconds)});

describe('the stop report in the background', () => {
	let stops: unknown[];

	beforeEach(() => {
		stops = [];
		jest.useFakeTimers();
		jest.spyOn(globalThis, 'fetch').mockImplementation(async (_url, options) => {
			stops.push(options?.body);
			return {} as never;
		});
		setPlaybackSession(at(8));
	});
	afterEach(() => {
		jest.restoreAllMocks();
		jest.useRealTimers();
	});

	it('is the page\'s when the page still gets to it', () => {
		stopInBackground();
		sendStopReport(at(10));
		jest.runAllTimers();
		expect(stops).toEqual(['10']);
	});

	it('is the last one the page left when it doesn\'t', () => {
		stopInBackground();
		jest.runAllTimers();
		expect(stops).toEqual(['8']);
	});
});
