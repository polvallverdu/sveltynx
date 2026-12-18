import { device } from "sveltynx/device";
import { nativeModule } from "sveltynx/module";

export function reportCheck(message: string): void {
	console.info(message);
	if (device.platform === "ios") nativeModule("Echo").call("logCheck", message);
}

/** What a native module has to do. A check throws if the module does not do it. */
export type Checks = Record<string, () => unknown>;

export function equal(found: unknown, wanted: unknown): void {
	const [a, b] = [show(found), show(wanted)];
	if (a !== b) throw new Error(`found ${a}, wanted ${b}`);
}

export async function fails(body: () => unknown, message: RegExp): Promise<void> {
	let error: unknown;
	try {
		await body();
	} catch (thrown) {
		error = thrown;
	}
	if (!error) throw new Error("it did not fail");
	if (!message.test(String(error))) throw new Error(`it failed with ${error}`);
}

const show = (value: unknown): string =>
	JSON.stringify(value, (_, item) => {
		if (item instanceof Uint8Array) return `bytes ${[...item].join(" ")}`;
		// Swift's dictionaries have no order.
		if (item && typeof item === "object" && !Array.isArray(item)) {
			return Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)));
		}
		return item;
	}) ?? String(value);

export const later = (milliseconds: number) =>
	new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

/** Waits until something is true, and fails if it is not true in time. */
export async function waitFor(
	what: string,
	found: () => unknown,
	milliseconds = 5000,
): Promise<void> {
	const end = Date.now() + milliseconds;
	while (!(await found())) {
		if (Date.now() > end) throw new Error(`${what} did not happen in ${milliseconds} ms`);
		await later(50);
	}
}
