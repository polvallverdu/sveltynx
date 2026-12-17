/// <reference lib="dom" />
import type { Subscription } from "sveltynx/module";
import { BatteryBase } from "./reactive.js";
import {
	type BatteryLevelEvent,
	BatteryState,
	type BatteryStateEvent,
	type PowerModeEvent,
	type PowerState,
} from "./types.js";

export type { Subscription } from "sveltynx/module";
export * from "./types.js";

/** What the browsers that have it give. Only Chrome and the browsers made from it do. */
interface BatteryManager extends EventTarget {
	readonly charging: boolean;
	readonly level: number;
}
type WithBattery = Navigator & { getBattery?: () => Promise<BatteryManager> };

const isBrowser = () => typeof navigator !== "undefined";

async function getManager(): Promise<BatteryManager | null> {
	const getBattery = isBrowser() ? (navigator as WithBattery).getBattery : undefined;
	return getBattery ? getBattery.call(navigator).catch(() => null) : null;
}

const stateOf = (charging: boolean, level: number) =>
	charging ? (level >= 1 ? BatteryState.FULL : BatteryState.CHARGING) : BatteryState.UNPLUGGED;

export async function isAvailableAsync(): Promise<boolean> {
	return isBrowser() && "getBattery" in navigator;
}

export async function getBatteryLevelAsync(): Promise<number> {
	return (await getManager())?.level ?? -1;
}

export async function getBatteryStateAsync(): Promise<BatteryState> {
	const manager = await getManager();
	return manager ? stateOf(manager.charging, manager.level) : BatteryState.UNKNOWN;
}

export async function isLowPowerModeEnabledAsync(): Promise<boolean> {
	return false;
}

export async function isBatteryOptimizationEnabledAsync(): Promise<boolean> {
	return false;
}

export async function getPowerStateAsync(): Promise<PowerState> {
	const [batteryLevel, batteryState, lowPowerMode] = await Promise.all([
		getBatteryLevelAsync(),
		getBatteryStateAsync(),
		isLowPowerModeEnabledAsync(),
	]);
	return { batteryLevel, batteryState, lowPowerMode };
}

/** Listens as long as the subscription lives. The browser's manager is asked only once. */
function listen(types: string[], tell: (manager: BatteryManager) => void): Subscription {
	let removed = false;
	let stop = () => {};
	getManager().then((manager) => {
		if (!manager || removed) return;
		const handler = () => tell(manager);
		for (const type of types) manager.addEventListener(type, handler);
		stop = () => {
			for (const type of types) manager.removeEventListener(type, handler);
		};
	});
	return {
		remove() {
			removed = true;
			stop();
		},
	};
}

export function addBatteryLevelListener(
	listener: (event: BatteryLevelEvent) => void,
): Subscription {
	return listen(["levelchange"], (manager) => listener({ batteryLevel: manager.level }));
}

/** Tells only when the state differs from the last one that it told. */
export function addBatteryStateListener(
	listener: (event: BatteryStateEvent) => void,
): Subscription {
	let last = BatteryState.UNKNOWN;
	return listen(["chargingchange", "levelchange"], (manager) => {
		const batteryState = stateOf(manager.charging, manager.level);
		if (batteryState === last) return;
		last = batteryState;
		listener({ batteryState });
	});
}

/** Browsers have no such mode, so it never comes. */
export function addLowPowerModeListener(_listener: (event: PowerModeEvent) => void): Subscription {
	return { remove() {} };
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
