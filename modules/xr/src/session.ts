import type { Projection, Stereo } from "./types.js";

export const PROJECTIONS: readonly Projection[] = ["flat", "180", "360"];
export const STEREOS: readonly Stereo[] = ["mono", "side-by-side", "top-bottom"];

/** A projection the native side knows, or an error that names the ones it does. */
export function projectionOf(value: unknown): Projection {
	if (value === undefined || value === null) return "flat";
	if (PROJECTIONS.includes(value as Projection)) return value as Projection;
	throw new Error(`projection must be "flat", "180" or "360", not ${JSON.stringify(value)}`);
}

export function stereoOf(value: unknown): Stereo {
	if (value === undefined || value === null) return "mono";
	if (STEREOS.includes(value as Stereo)) return value as Stereo;
	throw new Error(
		`stereo must be "mono", "side-by-side" or "top-bottom", not ${JSON.stringify(value)}`,
	);
}

export interface SessionEvents {
	/** The user or the system closed it. */
	closed(): void;
	failed(message: string): void;
}

interface Current {
	token: number;
	events: SessionEvents;
}

export interface Session {
	/** The projection or stereo changed while it is open. */
	update(projection: Projection, stereo: Stereo): void;
	/** Closes it, from the page. Not told back through `closed`. */
	close(): void;
}

/**
 * Who shows what immersively: one at a time, as a headset has one space. A newer one closes the one
 * before, which is told as if the user closed it, so its `open` goes back to false.
 */
export class Sessions<Open> {
	#count = 0;
	#current: Current | undefined;
	#changed = new Set<(immersive: boolean) => void>();

	constructor(
		private readonly native: {
			open(token: number, what: Open, projection: Projection, stereo: Stereo): Promise<void>;
			update(token: number, projection: Projection, stereo: Stereo): void;
			close(token: number): void;
		},
	) {}

	get isImmersive(): boolean {
		return this.#current !== undefined;
	}

	/** Calls `listener` when `isImmersive` changes. */
	watch(listener: (immersive: boolean) => void): () => void {
		this.#changed.add(listener);
		return () => this.#changed.delete(listener);
	}

	#set(current: Current | undefined): void {
		const was = this.isImmersive;
		this.#current = current;
		if (was !== this.isImmersive) for (const listener of this.#changed) listener(this.isImmersive);
	}

	open(what: Open, projection: Projection, stereo: Stereo, events: SessionEvents): Session {
		const before = this.#current;
		const token = ++this.#count;
		this.#current = { token, events };
		if (!before) for (const listener of this.#changed) listener(true);
		before?.events.closed();
		this.native.open(token, what, projection, stereo).catch((error: unknown) => {
			if (this.#current?.token !== token) return;
			this.#set(undefined);
			events.failed(error instanceof Error ? error.message : String(error));
		});
		return {
			update: (projection, stereo) => {
				if (this.#current?.token === token) this.native.update(token, projection, stereo);
			},
			close: () => {
				if (this.#current?.token !== token) return;
				this.#set(undefined);
				this.native.close(token);
			},
		};
	}

	/** The native side closed `token`: the user left, or it went wrong. */
	ended(token: number, error?: string | null): void {
		const current = this.#current;
		if (current?.token !== token) return;
		this.#set(undefined);
		if (error) current.events.failed(error);
		else current.events.closed();
	}
}
