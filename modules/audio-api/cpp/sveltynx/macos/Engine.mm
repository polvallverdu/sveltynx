// The macOS half of the engine's C API (include/sveltynx_audio_api.h and sveltynx_audio_api_macos.h).
// As ios/Engine.mm, without the audio session and its notifications, which macOS has not: each context
// plays through an AVAudioEngine of its own (MacAudioPlayer.mm).

#include "../Bridge.h"
#include "../nodes/ProcessorNode.h"
#include "sveltynx_audio_api_macos.h"

#import <CoreAudio/CoreAudio.h>
#import <Foundation/Foundation.h>

#include <atomic>
#include <memory>
#include <string>
#include <string_view>

struct SveltynxAudioEngine {
  std::unique_ptr<sveltynx::Bridge> bridge;
  sveltynx::Message answer;
  sveltynx::Message drained;
  /// Set while a drain is asked for, so many wake-ups make one.
  std::shared_ptr<std::atomic<bool>> woken = std::make_shared<std::atomic<bool>>(false);
  /// Cleared when the engine goes, so a drain already queued does nothing.
  std::shared_ptr<std::atomic<bool>> alive = std::make_shared<std::atomic<bool>>(true);
  /// For sveltynx_audio_engine_create, whose drains run on the main queue.
  SveltynxAudioEvents events = nullptr;
  void *context = nullptr;
};

namespace {

class CProcessor final : public sveltynx::Processor {
 public:
  explicit CProcessor(SveltynxAudioProcessor processor) : processor_(processor) {}
  ~CProcessor() override {
    if (processor_.destroy != nullptr) {
      processor_.destroy(processor_.state);
    }
  }
  void process(const float *const *input, float *const *output, int channels, int frames) override {
    processor_.process(processor_.state, input, output, channels, frames);
  }

 private:
  SveltynxAudioProcessor processor_;
};

} // namespace

extern "C" {

SveltynxAudioEngine *sveltynx_audio_engine_create_waking(SveltynxAudioWake wake, void *context) {
  auto *engine = new SveltynxAudioEngine();
  auto woken = engine->woken;
  auto alive = engine->alive;
  engine->bridge = std::make_unique<sveltynx::Bridge>([wake, context, woken, alive] {
    if (!alive->load() || woken->exchange(true)) {
      return;
    }
    wake(context);
  });
  return engine;
}

void sveltynx_audio_engine_drain(
    SveltynxAudioEngine *engine,
    const char **json,
    size_t *jsonSize,
    const uint8_t **bytes,
    size_t *size) {
  engine->woken->store(false);
  engine->drained = engine->bridge->drain();
  *json = engine->drained.json.data();
  *jsonSize = engine->drained.json.size();
  *bytes = engine->drained.bytes.data();
  *size = engine->drained.bytes.size();
}

SveltynxAudioEngine *sveltynx_audio_engine_create(SveltynxAudioEvents events, void *context) {
  auto *engine = new SveltynxAudioEngine();
  engine->events = events;
  engine->context = context;
  auto woken = engine->woken;
  auto alive = engine->alive;
  engine->bridge = std::make_unique<sveltynx::Bridge>([engine, woken, alive] {
    if (!alive->load() || woken->exchange(true)) {
      return;
    }
    dispatch_async(dispatch_get_main_queue(), ^{
      if (!alive->load()) {
        return;
      }
      const char *json;
      size_t jsonSize;
      const uint8_t *bytes;
      size_t size;
      sveltynx_audio_engine_drain(engine, &json, &jsonSize, &bytes, &size);
      if (std::string_view(json, jsonSize) != "[]") {
        engine->events(engine->context, json, jsonSize, bytes, size);
      }
    });
  });
  return engine;
}

void sveltynx_audio_engine_run(
    SveltynxAudioEngine *engine,
    const char *json,
    size_t jsonSize,
    const uint8_t *bytes,
    size_t size,
    const char **answer,
    size_t *answerSize,
    const uint8_t **answerBytes,
    size_t *answerBytesSize) {
  engine->answer = engine->bridge->run(std::string(json, jsonSize), bytes, size);
  *answer = engine->answer.json.data();
  *answerSize = engine->answer.json.size();
  *answerBytes = engine->answer.bytes.data();
  *answerBytesSize = engine->answer.bytes.size();
}

void sveltynx_audio_engine_destroy(SveltynxAudioEngine *engine) {
  engine->alive->store(false);
  engine->bridge.reset();
  delete engine;
}

void sveltynx_audio_set_processor_finder(SveltynxFindAudioProcessor find) {
  sveltynx::setProcessorFinder([find](const std::string &name, const std::string &options, float sampleRate) {
    SveltynxAudioProcessor processor{};
    if (find(name.c_str(), options.c_str(), sampleRate, &processor) != 0 || processor.process == nullptr) {
      return std::unique_ptr<sveltynx::Processor>();
    }
    return std::unique_ptr<sveltynx::Processor>(std::make_unique<CProcessor>(processor));
  });
}

double sveltynx_audio_output_sample_rate(void) {
  AudioObjectPropertyAddress address{
      kAudioHardwarePropertyDefaultOutputDevice, kAudioObjectPropertyScopeGlobal, kAudioObjectPropertyElementMain};
  AudioDeviceID device = kAudioObjectUnknown;
  UInt32 size = sizeof(device);
  if (AudioObjectGetPropertyData(kAudioObjectSystemObject, &address, 0, nullptr, &size, &device) != noErr ||
      device == kAudioObjectUnknown) {
    return 0;
  }
  Float64 rate = 0;
  size = sizeof(rate);
  address.mSelector = kAudioDevicePropertyNominalSampleRate;
  if (AudioObjectGetPropertyData(device, &address, 0, nullptr, &size, &rate) != noErr) {
    return 0;
  }
  return rate;
}

} // extern "C"
