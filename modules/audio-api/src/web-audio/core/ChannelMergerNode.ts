import { IChannelMergerNode } from '../jsi-interfaces.js';
import { ChannelMergerOptions } from '../types.js';
import AudioNode from './AudioNode.js';
import type BaseAudioContext from './BaseAudioContext.js';
import { validateChannelMergerOptions } from '../utils/validation/channelMergerSplitter.js';

export default class ChannelMergerNode extends AudioNode {
  constructor(context: BaseAudioContext, options?: ChannelMergerOptions) {
    validateChannelMergerOptions(options);
    const node: IChannelMergerNode = context.context.createChannelMerger(
      options || {}
    );
    super(context, node);
  }
}
