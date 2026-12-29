import { createContext, useContext } from 'solid-js'
import * as settings from '../../../state/settings.js'

// What the app's own rows read their settings through. A preview sets it to the settings being tried
// and the sample scores its ratings show in place of the server's.
export const TriedContext = createContext({ all: () => settings.all(), ratings: null })
export const useTried = () => useContext(TriedContext)
