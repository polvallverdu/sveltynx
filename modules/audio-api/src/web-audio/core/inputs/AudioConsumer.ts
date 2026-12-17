import type { IAudioConsumer } from '../../jsi-interfaces.js';

export default class AudioConsumer {
  /** @internal */
  readonly consumer: IAudioConsumer;

  constructor(consumer: IAudioConsumer) {
    this.consumer = consumer;
  }
}
