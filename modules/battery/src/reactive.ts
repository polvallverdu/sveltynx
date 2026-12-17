import { createSubscriber } from "svelte/reactivity";
import type { Subscription } from "sveltynx/module";
import {
	type BatteryLevelEvent,
	BatteryState,
	type BatteryStateEvent,
	type PowerModeEvent,
} from "./types.js";

export interface BatteryFunctions {
	getBatteryLevelAsync(): Promise<number>;
	getBatteryStateAsync(): Promise<BatteryState>;
	isLowPowerModeEnabledAsync(): Promise<boolean>;
	addBatteryLevelListener(listener: (event: BatteryLevelEvent) => void): Subscription;
	addBatteryStateListener(listener: (event: BatteryStateEvent) => void): Subscription;
	addLowPowerModeListener(listener: (event: PowerModeEvent) => void): Subscription;
}

/** A value that listens only while a component reads it. */
function reactive<Value>(
	initial: Value,
	read: () => Promise<Value>,
	listen: (set: (value: Value) => void) => Subscription,
) {
	let value = initial;
	const subscribe = createSubscriber((update) => {
		let listening = true;
		const set = (fresh: Value) => {
			if (!listening) return;
			value = fresh;
			update();
		};
		read().then(set, () => {});
		const subscription = listen(set);
		return () => {
			listening = false;
			subscription.remove();
		};
	});
	return () => {
		subscribe();
		return value;
	};
}

/** What `Battery` is made of: the functions of the phone or of the browser. */
export class BatteryBase {
	#level: () => number;
	#state: () => BatteryState;
	#lowPowerMode: () => boolean;

	constructor(functions: BatteryFunctions) {
		this.#level = reactive(-1, functions.getBatteryLevelAsync, (set) =>
			functions.addBatteryLevelListener(({ batteryLevel }) => set(batteryLevel)),
		);
		this.#state = reactive(BatteryState.UNKNOWN, functions.getBatteryStateAsync, (set) =>
			functions.addBatteryStateListener(({ batteryState }) => set(batteryState)),
		);
		this.#lowPowerMode = reactive(false, functions.isLowPowerModeEnabledAsync, (set) =>
			functions.addLowPowerModeListener(({ lowPowerMode }) => set(lowPowerMode)),
		);
	}

	/**
	 * From 0 to 1; `-1` until the phone says it. As with `addBatteryLevelListener`, it changes when
	 * the phone says the battery is low or okay again.
	 */
	get level(): number {
		return this.#level();
	}

	/** Whether it is charging, full or unplugged; `UNKNOWN` until the phone says it. */
	get state(): BatteryState {
		return this.#state();
	}

	/** Whether the power saver is on. */
	get lowPowerMode(): boolean {
		return this.#lowPowerMode();
	}
}
