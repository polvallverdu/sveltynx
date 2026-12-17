/* Your own sound processing in C or C++, for @sveltynx/audio-api's AudioWorkletNode on Android.
 *
 * Build a shared library with a function of the SveltynxCreateAudioProcessor type, and name it in
 * your module's AndroidManifest.xml:
 *
 *   <meta-data android:name="dev.sveltynx.audio.processor.bitcrusher"
 *       android:value="native:mysounds:create_bitcrusher" />
 *
 * where libmysounds.so is the library. The page then makes it with
 * `new AudioWorkletNode(context, "bitcrusher", { processorOptions: { bits: 4 } })`.
 */
#ifndef SVELTYNX_AUDIO_PROCESSOR_H
#define SVELTYNX_AUDIO_PROCESSOR_H

#ifdef __cplusplus
extern "C" {
#endif

typedef struct SveltynxAudioProcessor {
  void *state;
  /* On the sound thread, for each 128 frames: about every 3 ms. Do not allocate, lock or wait.
   * `input` and `output` have `channels` arrays of `frames` samples each. */
  void (*process)(void *state, const float *const *input, float *const *output, int channels, int frames);
  /* On the page's thread, once the node is gone. May be null. */
  void (*destroy)(void *state);
} SveltynxAudioProcessor;

/* Fills `processor` and returns 0, or returns another number when it cannot make one.
 * `options` is the JSON of processorOptions. */
typedef int (*SveltynxCreateAudioProcessor)(SveltynxAudioProcessor *processor, const char *options, double sampleRate);

#ifdef __cplusplus
}
#endif

#endif
