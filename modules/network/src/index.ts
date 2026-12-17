import { device } from "sveltynx/device";
import { NativeError, nativeModule, type Subscription } from "sveltynx/module";
import { NetworkBase } from "./reactive.js";
import type { NetworkState, NetworkStateEvent } from "./types.js";

export { type NetworkState, type NetworkStateEvent, NetworkStateType } from "./types.js";

const network = nativeModule("Network");

export async function getNetworkStateAsync(): Promise<NetworkState> {
	return network.callAsync("state");
}

/** The phone's IPv4 address in its network, or `0.0.0.0` if it has none. */
export async function getIpAddressAsync(): Promise<string> {
	return network.callAsync("ip");
}

/** Only on Android. iOS does not tell. */
export async function isAirplaneModeEnabledAsync(): Promise<boolean> {
	if (device.platform !== "android") {
		throw new NativeError("ERR_UNAVAILABLE", "iOS does not tell whether it is in airplane mode");
	}
	return network.callAsync("isAirplaneMode");
}

/** Calls the listener each time the network changes, and may call it once at the start. */
export function addNetworkStateListener(
	listener: (event: NetworkStateEvent) => void,
): Subscription {
	return network.on("change", listener);
}

/**
 * The network, for a component to read: `type`, `isConnected` and `isInternetReachable`, as
 * Expo's `useNetworkState`. It listens only while something reads it.
 *
 * ```svelte
 * <script>const network = new Network();</script>
 * {#if network.isConnected === false}<text>Offline</text>{/if}
 * ```
 */
export class Network extends NetworkBase {
	constructor() {
		super({ getNetworkStateAsync, addNetworkStateListener });
	}
}
