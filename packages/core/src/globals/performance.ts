const timeOrigin = Date.now();
let last = 0;

/** The time since the page started, in whole milliseconds, as the engine has no finer clock. */
export const performance = {
	timeOrigin,
	now(): number {
		// The clock of the phone can be set back, and this one never goes back.
		last = Math.max(last, Date.now() - timeOrigin);
		return last;
	},
};
