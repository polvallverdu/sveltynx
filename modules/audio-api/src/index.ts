// @sveltynx/audio-api: the Web Audio API on phones, with the classes of a browser. They are
// react-native-audio-api's own (web-audio/), and its C++ engine plays the sound.
import { install } from "./bridge.js";

export { calls as engineCalls } from "./bridge.js";

install();

import AudioContext from "./web-audio/core/AudioContext.js";
import OfflineAudioContext from "./web-audio/core/OfflineAudioContext.js";
import AudioWorkletNode from "./worklet.js";

export {
	type DynamicsCompressorOptions,
	default as DynamicsCompressorNode,
} from "./compressor.js";
export { default as AnalyserNode } from "./web-audio/core/AnalyserNode.js";
export { default as AudioBuffer } from "./web-audio/core/AudioBuffer.js";
export { default as AudioBufferQueueSourceNode } from "./web-audio/core/AudioBufferQueueSourceNode.js";
export { default as AudioBufferSourceNode } from "./web-audio/core/AudioBufferSourceNode.js";
export { decodeAudioData, decodePCMInBase64 } from "./web-audio/core/AudioDecoder.js";
export { default as AudioDestinationNode } from "./web-audio/core/AudioDestinationNode.js";
export { default as AudioListener } from "./web-audio/core/AudioListener.js";
export { default as AudioNode } from "./web-audio/core/AudioNode.js";
export { default as AudioParam } from "./web-audio/core/AudioParam.js";
export { default as AudioScheduledSourceNode } from "./web-audio/core/AudioScheduledSourceNode.js";
export { default as BaseAudioContext } from "./web-audio/core/BaseAudioContext.js";
export { default as BiquadFilterNode } from "./web-audio/core/BiquadFilterNode.js";
export { default as ChannelMergerNode } from "./web-audio/core/ChannelMergerNode.js";
export { default as ChannelSplitterNode } from "./web-audio/core/ChannelSplitterNode.js";
export { default as ConstantSourceNode } from "./web-audio/core/ConstantSourceNode.js";
export { default as ConvolverNode } from "./web-audio/core/ConvolverNode.js";
export { default as DelayNode } from "./web-audio/core/DelayNode.js";
export { default as GainNode } from "./web-audio/core/GainNode.js";
export { default as IIRFilterNode } from "./web-audio/core/IIRFilterNode.js";
export { default as OscillatorNode } from "./web-audio/core/OscillatorNode.js";
export { default as PannerNode } from "./web-audio/core/PannerNode.js";
export { default as PeriodicWave } from "./web-audio/core/PeriodicWave.js";
export { default as StereoPannerNode } from "./web-audio/core/StereoPannerNode.js";
export { default as WaveShaperNode } from "./web-audio/core/WaveShaperNode.js";
export * from "./web-audio/errors/index.js";
export type * from "./web-audio/types.js";
export {
	AudioWorklet,
	type AudioWorkletNodeOptions,
	default as AudioWorkletNode,
} from "./worklet.js";
export { AudioContext, OfflineAudioContext };

// As in a browser, code written for one (a sound effect from an AI agent, say) finds AudioContext
// without importing it, once anything imports this package.
const scope = globalThis as Record<string, unknown>;
scope.AudioContext ??= AudioContext;
scope.OfflineAudioContext ??= OfflineAudioContext;
scope.AudioWorkletNode ??= AudioWorkletNode;
