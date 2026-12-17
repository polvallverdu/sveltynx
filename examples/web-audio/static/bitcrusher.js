// The browser's half of the bitcrusher: the phone's is modules/bitcrusher (Kotlin).
class Bitcrusher extends AudioWorkletProcessor {
	constructor(options) {
		super();
		this.steps = 2 ** (options.processorOptions?.bits ?? 4) / 2;
	}
	process([input], [output]) {
		for (let channel = 0; channel < output.length; channel++) {
			const from = input[channel];
			const to = output[channel];
			if (!from) continue;
			for (let i = 0; i < to.length; i++) to[i] = Math.round(from[i] * this.steps) / this.steps;
		}
		return true;
	}
}
registerProcessor("bitcrusher", Bitcrusher);
