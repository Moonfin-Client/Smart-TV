import AsyncStorage from '@amazon-devices/react-native-async-storage__async-storage';
import {readPlayerChoice, savePlayerChoice} from '../src/playerChoice';

jest.mock('@amazon-devices/react-native-async-storage__async-storage', () =>
	require('@amazon-devices/react-native-async-storage__async-storage/jest/async-storage-mock'));

describe('the choice to play with the engine', () => {
	it('is off until it was turned on', async () => {
		expect(await readPlayerChoice()).toBe(false);
		await savePlayerChoice(true);
		expect(await readPlayerChoice()).toBe(true);
		await savePlayerChoice(false);
		expect(await readPlayerChoice()).toBe(false);
	});

	it('is off when it can\'t be read', async () => {
		await savePlayerChoice(true);
		jest.spyOn(console, 'warn').mockImplementation();
		jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('locked'));
		expect(await readPlayerChoice()).toBe(false);
	});
});
