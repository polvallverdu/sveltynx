// The Web Audio API's DynamicsCompressorNode, which react-native-audio-api does not have. Its engine
// half is Sveltynx's own (cpp/sveltynx/nodes).

import AudioNode from "./web-audio/core/AudioNode.js";
import AudioParam from "./web-audio/core/AudioParam.js";
import BaseAudioContext from "./web-audio/core/BaseAudioContext.js";
import type { IAudioNode, IAudioParam, IBaseAudioContext } from "./web-audio/jsi-interfaces.js";
import type { AudioNodeOptions } from "./web-audio/types.js";

export interface DynamicsCompressorOptions extends AudioNodeOptions {
	threshold?: number;
	knee?: number;
	ratio?: number;
	attack?: number;
	release?: number;
}

interface IDynamicsCompressorNode extends IAudioNode {
	readonly threshold: IAudioParam;
	readonly knee: IAudioParam;
	readonly ratio: IAudioParam;
	readonly attack: IAudioParam;
	readonly release: IAudioParam;
	readonly reduction: number;
}

declare global {
	var __createDynamicsCompressor: (
		context: IBaseAudioContext,
		options: DynamicsCompressorOptions,
	) => IDynamicsCompressorNode;
}

export default class DynamicsCompressorNode extends AudioNode {
	readonly threshold: AudioParam;
	readonly knee: AudioParam;
	readonly ratio: AudioParam;
	readonly attack: AudioParam;
	readonly release: AudioParam;

	constructor(context: BaseAudioContext, options?: DynamicsCompressorOptions) {
		const node = globalThis.__createDynamicsCompressor(context.context, options ?? {});
		super(context, node, options);
		this.threshold = new AudioParam(node.threshold, context);
		this.knee = new AudioParam(node.knee, context);
		this.ratio = new AudioParam(node.ratio, context);
		this.attack = new AudioParam(node.attack, context);
		this.release = new AudioParam(node.release, context);
	}

	/** How many decibels the compressor takes off now. */
	get reduction(): number {
		return (this.node as IDynamicsCompressorNode).reduction;
	}
}

declare module "./web-audio/core/BaseAudioContext.js" {
	export default interface BaseAudioContext {
		createDynamicsCompressor(): DynamicsCompressorNode;
	}
}

BaseAudioContext.prototype.createDynamicsCompressor = function (this: BaseAudioContext) {
	return new DynamicsCompressorNode(this);
};
