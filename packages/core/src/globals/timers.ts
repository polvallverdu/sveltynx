type Clear = (id?: unknown) => void;

/** Clearing a timer that was never set does nothing in a browser, and is an error in Lynx's engine. */
export function calmTimers(scope: object = globalThis): void {
	const timers = scope as Record<string, Clear | undefined>;
	for (const name of ["clearTimeout", "clearInterval"]) {
		const clear = timers[name];
		if (!clear) continue;
		timers[name] = (id) => {
			if (typeof id === "number") clear(id);
		};
	}
}
