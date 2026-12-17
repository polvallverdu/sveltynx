import { nativeModule, type Subscription } from "sveltynx/module";
import { BatteryBase } from "./reactive.js";
import type {
	BatteryLevelEvent,
	BatteryState,
	BatteryStateEvent,
	PowerModeEvent,
	PowerState,
} from "./types.js";

export type { Subscription } from "sveltynx/module";
export * from "./types.js";

const battery = nativeModule("Battery");

export async function isAvailableAsync(): Promise<boolean> {
	return battery.isAvailable;
}

/** From 0 to 1, or -1 if the phone does not tell. */
export async function getBatteryLevelAsync(): Promise<number> {
	return battery.callAsync("getBatteryLevel");
}

export async function getBatteryStateAsync(): Promise<BatteryState> {
	return battery.callAsync("getBatteryState");
}

/** Android's power saver, and iOS's low power mode. */
export async function isLowPowerModeEnabledAsync(): Promise<boolean> {
	return battery.callAsync("isLowPowerModeEnabled");
}

/** Only on Android. It is `false` elsewhere. */
export async function isBatteryOptimizationEnabledAsync(): Promise<boolean> {
	return battery.callAsync("isBatteryOptimizationEnabled");
}

export async function getPowerStateAsync(): Promise<PowerState> {
	const [batteryLevel, batteryState, lowPowerMode] = await Promise.all([
		getBatteryLevelAsync(),
		getBatteryStateAsync(),
		isLowPowerModeEnabledAsync(),
	]);
	return { batteryLevel, batteryState, lowPowerMode };
}

/**
 * On Android it comes only when the level falls below the phone's "low" mark, and when it rises
 * above it again, as in Expo.
 */
export function addBatteryLevelListener(
	listener: (event: BatteryLevelEvent) => void,
): Subscription {
	return battery.on("levelChange", listener);
}

export function addBatteryStateListener(
	listener: (event: BatteryStateEvent) => void,
): Subscription {
	return battery.on("stateChange", listener);
}

export function addLowPowerModeListener(listener: (event: PowerModeEvent) => void): Subscription {
	return battery.on("powerModeChange", listener);
}

/**
 * The battery, for a component to read: `level`, `state` and `lowPowerMode`. Each listens to the
 * phone only while something reads it, and stops when nothing does.
 *
 * ```svelte
 * <script>const battery = new Battery();</script>
 * <text>{Math.round(battery.level * 100)}%</text>
 * ```
 */
export class Battery extends BatteryBase {
	constructor() {
		super({
			getBatteryLevelAsync,
			getBatteryStateAsync,
			isLowPowerModeEnabledAsync,
			addBatteryLevelListener,
			addBatteryStateListener,
			addLowPowerModeListener,
		});
	}
}
