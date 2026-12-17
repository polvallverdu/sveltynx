// `new AudioWorkletNode(context, "bitcrusher")`: in a browser an AudioWorklet in JavaScript, on a phone
// a processor of the app's own, in Kotlin, Swift or C (see the guide). The page's code is the same.
import AudioNode from "./web-audio/core/AudioNode.js";
import BaseAudioContext from "./web-audio/core/BaseAudioContext.js";
import type { IAudioNode, IBaseAudioContext } from "./web-audio/jsi-interfaces.js";
import type { AudioNodeOptions } from "./web-audio/types.js";

export interface AudioWorkletNodeOptions extends AudioNodeOptions {
	/** Given to the processor when it is made: plain values only. */
	processorOptions?: Record<string, unknown>;
}

declare global {
	var __createProcessorNode: (
		context: IBaseAudioContext,
		name: string,
		options: string,
		nodeOptions: AudioNodeOptions,
	) => IAudioNode;
}

export default class AudioWorkletNode extends AudioNode {
	/** The browser's has the processor's AudioParams; native processors take options instead. */
	readonly parameters: ReadonlyMap<string, never> = new Map<string, never>();
	onprocessorerror: ((event: unknown) => void) | null = null;

	constructor(context: BaseAudioContext, name: string, options?: AudioWorkletNodeOptions) {
		const { processorOptions, ...nodeOptions } = options ?? {};
		super(
			context,
			globalThis.__createProcessorNode(
				context.context,
				name,
				JSON.stringify(processorOptions ?? {}),
				nodeOptions,
			),
			nodeOptions,
		);
	}
}

/** A context's `audioWorklet`. The processors are the app's native ones, so there is no module to add. */
export class AudioWorklet {
	async addModule(_url: string | URL): Promise<void> {}
}

declare module "./web-audio/core/BaseAudioContext.js" {
	export default interface BaseAudioContext {
		readonly audioWorklet: AudioWorklet;
	}
}

const worklet = new AudioWorklet();
Object.defineProperty(BaseAudioContext.prototype, "audioWorklet", {
	configurable: true,
	get: () => worklet,
});
