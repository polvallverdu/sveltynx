/* What the macOS desktop host adds to the engine's C API (../include/sveltynx_audio_api.h). There the
 * page's operations come from Node, whose thread is not the main queue's, so the engine asks to be
 * woken instead of draining on the main queue itself. */
#ifndef SVELTYNX_AUDIO_API_MACOS_H
#define SVELTYNX_AUDIO_API_MACOS_H

#include "../include/sveltynx_audio_api.h"

#ifdef __cplusplus
extern "C" {
#endif

/* On any thread, once for whatever settles until the next drain: asks for a call of
 * sveltynx_audio_engine_drain on the thread that runs the engine. */
typedef void (*SveltynxAudioWake)(void *context);

SveltynxAudioEngine *sveltynx_audio_engine_create_waking(SveltynxAudioWake wake, void *context);

/* What settled since, as JSON ("[]" for nothing) and the bytes it points into. They stay valid until
 * the next call. */
void sveltynx_audio_engine_drain(
    SveltynxAudioEngine *engine,
    const char **json,
    size_t *jsonSize,
    const uint8_t **bytes,
    size_t *size);

/* The default output device's rate, or 0 when there is none. */
double sveltynx_audio_output_sample_rate(void);

#ifdef __cplusplus
}
#endif

#endif
