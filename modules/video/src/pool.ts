import { createSubscriber } from "svelte/reactivity";
import type { VideoClaim, VideoPlayer, VideoPool, VideoSource } from "./types.js";

const uriOf = (source: VideoSource) => (typeof source === "string" ? source : (source?.uri ?? ""));

interface Entry {
	player: VideoPlayer;
	uri: string;
	claim: Claim | undefined;
}

class Claim implements VideoClaim {
	#player: VideoPlayer | null = null;
	#changed: (() => void) | undefined;
	#subscribe = createSubscriber((changed) => {
		this.#changed = changed;
		return () => {
			this.#changed = undefined;
		};
	});
	/** When it took a player, to know the oldest. */
	since = 0;

	constructor(private readonly onRelease: (claim: Claim) => void) {}

	get player() {
		this.#subscribe();
		return this.#player;
	}

	set(player: VideoPlayer | null) {
		this.#player = player;
		this.#changed?.();
	}

	release() {
		this.onRelease(this);
	}
}

/**
 * A few players that the rows of a list share, as a phone can decode only a few films at once.
 * A row claims one when it comes into sight and releases it when it leaves; when all are taken,
 * the row that has had its player longest gives it up.
 */
export function makePool(size: number, make: (source: VideoSource) => VideoPlayer): VideoPool {
	const entries: Entry[] = [];
	let clock = 0;
	let isReleased = false;
	const free = (claim: Claim) => {
		const entry = entries.find((entry) => entry.claim === claim);
		if (!entry) return;
		entry.claim = undefined;
		entry.player.pause();
		claim.set(null);
	};
	return {
		size,
		get playerCount() {
			return entries.length;
		},
		claim(source) {
			if (isReleased) throw new Error("This video pool was released");
			const uri = uriOf(source);
			const claim = new Claim(free);
			const unclaimed = entries.filter((entry) => !entry.claim);
			let entry =
				unclaimed.find((entry) => entry.uri === uri) ??
				unclaimed[0] ??
				(entries.length < size
					? undefined
					: entries.reduce((a, b) => ((a.claim?.since ?? 0) <= (b.claim?.since ?? 0) ? a : b)));
			if (!entry) {
				entry = { player: make(source), uri, claim: undefined };
				entries.push(entry);
			} else {
				if (entry.claim) {
					entry.claim.set(null);
					entry.player.pause();
				}
				if (entry.uri !== uri) {
					entry.player.replace(source);
					entry.uri = uri;
				}
			}
			entry.claim = claim;
			claim.since = ++clock;
			claim.set(entry.player);
			return claim;
		},
		release() {
			isReleased = true;
			for (const entry of entries.splice(0)) {
				entry.claim?.set(null);
				entry.player.release();
			}
		},
	};
}
