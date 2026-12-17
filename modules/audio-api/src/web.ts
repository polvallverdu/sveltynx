// @sveltynx/audio-api in a browser: the browser's own Web Audio API.
const scope = globalThis as unknown as typeof window;

export const AudioContext = scope.AudioContext;
export const OfflineAudioContext = scope.OfflineAudioContext;
export const AnalyserNode = scope.AnalyserNode;
export const AudioBuffer = scope.AudioBuffer;
export const AudioBufferSourceNode = scope.AudioBufferSourceNode;
export const AudioDestinationNode = scope.AudioDestinationNode;
export const AudioListener = scope.AudioListener;
export const AudioNode = scope.AudioNode;
export const AudioParam = scope.AudioParam;
export const AudioScheduledSourceNode = scope.AudioScheduledSourceNode;
export const BaseAudioContext = scope.BaseAudioContext;
export const BiquadFilterNode = scope.BiquadFilterNode;
export const ChannelMergerNode = scope.ChannelMergerNode;
export const ChannelSplitterNode = scope.ChannelSplitterNode;
export const ConstantSourceNode = scope.ConstantSourceNode;
export const ConvolverNode = scope.ConvolverNode;
export const DelayNode = scope.DelayNode;
export const DynamicsCompressorNode = scope.DynamicsCompressorNode;
export const GainNode = scope.GainNode;
export const IIRFilterNode = scope.IIRFilterNode;
export const OscillatorNode = scope.OscillatorNode;
export const PannerNode = scope.PannerNode;
export const PeriodicWave = scope.PeriodicWave;
export const StereoPannerNode = scope.StereoPannerNode;
export const WaveShaperNode = scope.WaveShaperNode;
export const AudioWorkletNode = scope.AudioWorkletNode;
export const AudioWorklet = scope.AudioWorklet;

/** Decodes a whole file, as a context's decodeAudioData does. */
export async function decodeAudioData(
	data: ArrayBuffer,
	sampleRate?: number,
): Promise<globalThis.AudioBuffer> {
	const context = new OfflineAudioContext(1, 1, sampleRate ?? 44100);
	return context.decodeAudioData(data);
}

/** How many calls went to the engine: none in a browser. */
export const engineCalls = { count: 0 };
