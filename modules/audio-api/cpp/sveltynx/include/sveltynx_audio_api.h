/* The engine of @sveltynx/audio-api for Swift (ios/AudioApiModule.swift). Not compiled yet: the
 * iOS half waits for a Mac to build and test it. */
#ifndef SVELTYNX_AUDIO_API_H
#define SVELTYNX_AUDIO_API_H

#include <stddef.h>
#include <stdint.h>

#include "sveltynx_audio_processor.h"

#ifdef __cplusplus
extern "C" {
#endif

typedef struct SveltynxAudioEngine SveltynxAudioEngine;

/* On the main thread: what settled since, as JSON and the bytes it points into. */
typedef void (*SveltynxAudioEvents)(void *context, const char *json, size_t jsonSize, const uint8_t *bytes, size_t size);

/* On the main thread, which is the page's. */
SveltynxAudioEngine *sveltynx_audio_engine_create(SveltynxAudioEvents events, void *context);

/* Runs the page's operations. The answer's JSON and bytes stay valid until the next call. */
void sveltynx_audio_engine_run(
    SveltynxAudioEngine *engine,
    const char *json,
    size_t jsonSize,
    const uint8_t *bytes,
    size_t size,
    const char **answer,
    size_t *answerSize,
    const uint8_t **answerBytes,
    size_t *answerBytesSize);

void sveltynx_audio_engine_destroy(SveltynxAudioEngine *engine);

/* How the app's processors are found: fills `into` and returns 0, or returns another number when
 * there is none of `name`. Set once, from Swift. */
typedef int (*SveltynxFindAudioProcessor)(const char *name, const char *options, double sampleRate, SveltynxAudioProcessor *into);
void sveltynx_audio_set_processor_finder(SveltynxFindAudioProcessor find);

#ifdef __cplusplus
}
#endif

#endif
