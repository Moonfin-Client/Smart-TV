// The server counts a season with nothing unplayed as played, and a season that isn't in the
// library has nothing unplayed by definition, so the ones it lists as Virtual come back played
// as well. Only something really in the library gets the mark.
export const showsWatchedCheck = (item) =>
	Boolean(item?.UserData?.Played) && item?.LocationType !== 'Virtual';

// The server sends a finished series or season back at 100%, and a full bar next to its watched
// check reads as still in progress, so only part way counts.
export const showsProgressBar = (percent) => percent > 0 && percent < 100;
