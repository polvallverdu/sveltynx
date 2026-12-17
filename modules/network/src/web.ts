import { NetworkBase } from "./reactive.js";
import { type NetworkState, type NetworkStateEvent, NetworkStateType } from "./types.js";

export { type NetworkState, type NetworkStateEvent, NetworkStateType } from "./types.js";

declare const navigator: { onLine: boolean } | undefined;
declare function fetch(url: string): Promise<{ json(): Promise<{ ip: string }> }>;
declare const window: {
	addEventListener(type: string, listener: () => void): void;
	removeEventListener(type: string, listener: () => void): void;
};

function read(): NetworkState {
	// SvelteKit's server has no navigator.
	const isOnline = typeof navigator === "undefined" ? false : navigator.onLine;
	return {
		type: isOnline ? NetworkStateType.UNKNOWN : NetworkStateType.NONE,
		isConnected: isOnline,
		isInternetReachable: isOnline,
	};
}

export async function getNetworkStateAsync(): Promise<NetworkState> {
	return read();
}

/**
 * A page cannot see the address in its own network. As in Expo, this asks https://www.ipify.org for
 * the one that the internet sees.
 */
export async function getIpAddressAsync(): Promise<string> {
	const answer = await fetch("https://api.ipify.org?format=json");
	return (await answer.json()).ip;
}

export async function isAirplaneModeEnabledAsync(): Promise<boolean> {
	return false;
}

export function addNetworkStateListener(listener: (event: NetworkStateEvent) => void): {
	remove(): void;
} {
	const tell = () => listener(read());
	window.addEventListener("online", tell);
	window.addEventListener("offline", tell);
	return {
		remove() {
			window.removeEventListener("online", tell);
			window.removeEventListener("offline", tell);
		},
	};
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
