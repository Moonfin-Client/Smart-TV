// The viewer's choice to play with the Prismatic Engine. The page has it with the other settings, but
// the picture has to be laid under the page before the page is there, so the shell keeps it as well.
import AsyncStorage from '@amazon-devices/react-native-async-storage__async-storage';

const KEY = 'nativePlayer';

export const readPlayerChoice = async (): Promise<boolean> => {
	try {
		return (await AsyncStorage.getItem(KEY)) === 'true';
	} catch (e) {
		console.warn('[moonfin] player choice not read', e);
		return false;
	}
};

export const savePlayerChoice = async (on: boolean) => {
	try {
		await AsyncStorage.setItem(KEY, String(on));
	} catch (e) {
		console.warn('[moonfin] player choice not saved', e);
	}
};
