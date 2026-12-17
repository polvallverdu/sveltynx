import { createSubscriber } from "svelte/reactivity";
import type { Subscription } from "sveltynx/module";
import type { NetworkState, NetworkStateEvent, NetworkStateType } from "./types.js";

export interface NetworkFunctions {
	getNetworkStateAsync(): Promise<NetworkState>;
	addNetworkStateListener(listener: (event: NetworkStateEvent) => void): Subscription;
}

/** What `Network` is made of: the functions of the phone or of the browser. */
export class NetworkBase {
	#state: NetworkState = {};
	#subscribe: () => void;

	constructor(functions: NetworkFunctions) {
		this.#subscribe = createSubscriber((update) => {
			let listening = true;
			const set = (state: NetworkState) => {
				if (!listening) return;
				this.#state = state;
				update();
			};
			functions.getNetworkStateAsync().then(set, () => {});
			const subscription = functions.addNetworkStateListener(set);
			return () => {
				listening = false;
				subscription.remove();
			};
		});
	}

	/** The kind of network; `undefined` until the phone says it. */
	get type(): NetworkStateType | undefined {
		this.#subscribe();
		return this.#state.type;
	}

	/** Whether there is a network. It may not lead to the internet. */
	get isConnected(): boolean | undefined {
		this.#subscribe();
		return this.#state.isConnected;
	}

	/** Android checks it. iOS and browsers only repeat `isConnected`. */
	get isInternetReachable(): boolean | undefined {
		this.#subscribe();
		return this.#state.isInternetReachable;
	}
}
