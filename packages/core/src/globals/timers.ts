type Clear = (id?: unknown) => void;
type Start = (run: unknown, milliseconds: number) => unknown;

/**
 * Makes the engine's timers take what a browser's take:
 * - It waits only for a whole number. One with a fraction counts as 0, so a retry after `1000 *
 *   Math.random()` came at once, and anything but a number throws. `| 0` is what browsers do with a delay.
 * - It gives the function an empty object, and not what stands after the delay.
 * - Clearing a timer that was never set is an error in it, and does nothing in a browser.
 */
export function calmTimers(scope: object = globalThis): void {
	const timers = scope as Record<string, unknown>;
	for (const name of ["setTimeout", "setInterval"]) {
		const start = timers[name] as Start | undefined;
		if (!start) continue;
		timers[name] = (run: unknown, delay?: unknown, ...args: unknown[]) => {
			// The engine itself says what is wrong with a `run` that is no function.
			const call = typeof run === "function" ? () => run(...args) : run;
			return start(call, Math.max((delay as number) | 0, 0));
		};
	}
	for (const name of ["clearTimeout", "clearInterval"]) {
		const clear = timers[name] as Clear | undefined;
		if (!clear) continue;
		timers[name] = (id: unknown) => {
			if (typeof id === "number") clear(id);
		};
	}
}
