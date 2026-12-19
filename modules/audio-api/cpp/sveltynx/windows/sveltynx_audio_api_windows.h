/* What the Windows desktop host adds to the engine's C API (../include/sveltynx_audio_api.h). As on
 * macOS (../macos/sveltynx_audio_api_macos.h), the page's operations come from Node, so the engine asks
 * to be woken instead of draining on a thread of its own choosing. */
#ifndef SVELTYNX_AUDIO_API_WINDOWS_H
#define SVELTYNX_AUDIO_API_WINDOWS_H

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

/* The default output device's mix rate (WASAPI's shared-mode format), or 0 when there is none. */
double sveltynx_audio_output_sample_rate(void);

/* Frames the WASAPI streams of this process have rendered, over every context since it started. For
 * tests: it says the device pulled the graph. */
uint64_t sveltynx_audio_rendered_frames(void);

#ifdef __cplusplus
}
#endif

#endif
