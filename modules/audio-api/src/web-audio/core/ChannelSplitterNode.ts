import { IChannelSplitterNode } from '../jsi-interfaces.js';
import { ChannelSplitterOptions } from '../types.js';
import AudioNode from './AudioNode.js';
import type BaseAudioContext from './BaseAudioContext.js';
import { validateChannelSplitterOptions } from '../utils/validation/channelMergerSplitter.js';

export default class ChannelSplitterNode extends AudioNode {
  constructor(context: BaseAudioContext, options?: ChannelSplitterOptions) {
    validateChannelSplitterOptions(options);
    const node: IChannelSplitterNode = context.context.createChannelSplitter(
      options || {}
    );
    super(context, node);
  }
}
