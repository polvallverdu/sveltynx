import { IPeriodicWave } from '../jsi-interfaces.js';
import type BaseAudioContext from './BaseAudioContext.js';
import { PeriodicWaveOptions } from '../types.js';
import { normalizePeriodicWaveOptions } from '../utils/periodicWave.js';
import { PeriodicWaveOptionsValidator } from '../utils/validation/index.js';

export default class PeriodicWave {
  /** @internal */
  public readonly periodicWave: IPeriodicWave;

  constructor(context: BaseAudioContext, options?: PeriodicWaveOptions) {
    PeriodicWaveOptionsValidator.validate(options);
    const finalOptions = normalizePeriodicWaveOptions(options);
    this.periodicWave = context.context.createPeriodicWave(
      finalOptions.real,
      finalOptions.imag,
      finalOptions.disableNormalization
    );
  }
}
