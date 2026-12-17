import { IGainNode } from '../jsi-interfaces.js';
import { GainOptions } from '../types.js';
import AudioNode from './AudioNode.js';
import AudioParam from './AudioParam.js';
import type BaseAudioContext from './BaseAudioContext.js';

export default class GainNode extends AudioNode {
  readonly gain: AudioParam;

  constructor(context: BaseAudioContext, options?: GainOptions) {
    const gainNode: IGainNode = context.context.createGain(options || {});
    super(context, gainNode, options);
    this.gain = new AudioParam(gainNode.gain, context);
  }
}
