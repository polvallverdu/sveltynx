import { IStereoPannerNode } from '../jsi-interfaces.js';
import { StereoPannerOptions } from '../types.js';
import AudioNode from './AudioNode.js';
import AudioParam from './AudioParam.js';
import type BaseAudioContext from './BaseAudioContext.js';

export default class StereoPannerNode extends AudioNode {
  readonly pan: AudioParam;

  constructor(context: BaseAudioContext, options?: StereoPannerOptions) {
    const pan: IStereoPannerNode = context.context.createStereoPanner(
      options || {}
    );
    super(context, pan, options);
    this.pan = new AudioParam(pan.pan, context);
  }
}
