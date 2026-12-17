import { IConstantSourceNode } from '../jsi-interfaces.js';
import { ConstantSourceOptions } from '../types.js';
import AudioParam from './AudioParam.js';
import AudioScheduledSourceNode from './AudioScheduledSourceNode.js';
import type BaseAudioContext from './BaseAudioContext.js';

export default class ConstantSourceNode extends AudioScheduledSourceNode {
  readonly offset: AudioParam;

  constructor(context: BaseAudioContext, options?: ConstantSourceOptions) {
    const node: IConstantSourceNode = context.context.createConstantSource(
      options || {}
    );
    super(context, node, options);
    this.offset = new AudioParam(node.offset, context);
  }
}
