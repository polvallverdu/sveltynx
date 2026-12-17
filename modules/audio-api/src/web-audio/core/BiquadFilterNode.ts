import { InvalidAccessError } from '../errors/index.js';
import { IBiquadFilterNode } from '../jsi-interfaces.js';
import AudioNode from './AudioNode.js';
import AudioParam from './AudioParam.js';
import type BaseAudioContext from './BaseAudioContext.js';
import { BiquadFilterOptions } from '../types.js';

export default class BiquadFilterNode extends AudioNode {
  readonly frequency: AudioParam;
  readonly detune: AudioParam;
  readonly Q: AudioParam;
  readonly gain: AudioParam;

  constructor(context: BaseAudioContext, options?: BiquadFilterOptions) {
    const biquadFilter: IBiquadFilterNode = context.context.createBiquadFilter(
      options || {}
    );
    super(context, biquadFilter, options);
    this.frequency = new AudioParam(biquadFilter.frequency, context);
    this.detune = new AudioParam(biquadFilter.detune, context);
    this.Q = new AudioParam(biquadFilter.Q, context);
    this.gain = new AudioParam(biquadFilter.gain, context);
  }

  public get type(): BiquadFilterType {
    return (this.node as IBiquadFilterNode).type;
  }

  public set type(value: BiquadFilterType) {
    (this.node as IBiquadFilterNode).type = value;
  }

  public getFrequencyResponse(
    frequencyArray: Float32Array,
    magResponseOutput: Float32Array,
    phaseResponseOutput: Float32Array
  ) {
    if (
      frequencyArray.length !== magResponseOutput.length ||
      frequencyArray.length !== phaseResponseOutput.length
    ) {
      throw new InvalidAccessError(
        `The lengths of the arrays are not the same frequencyArray: ${frequencyArray.length}, magResponseOutput: ${magResponseOutput.length}, phaseResponseOutput: ${phaseResponseOutput.length}`
      );
    }
    (this.node as IBiquadFilterNode).getFrequencyResponse(
      frequencyArray,
      magResponseOutput,
      phaseResponseOutput
    );
  }
}
