import AudioNode from './AudioNode.js';
import AudioParam from './AudioParam.js';
import type BaseAudioContext from './BaseAudioContext.js';
import { DelayOptions } from '../types.js';
import { DelayOptionsValidator } from '../utils/validation/index.js';

export default class DelayNode extends AudioNode {
  readonly delayTime: AudioParam;

  constructor(context: BaseAudioContext, options?: DelayOptions) {
    DelayOptionsValidator.validate(options);
    const delay = context.context.createDelay(options || {});
    super(context, delay, options);
    this.delayTime = new AudioParam(delay.delayTime, context);
  }
}
