// The iOS half of the engine's C API (include/sveltynx_audio_api.h). Everything but the wake-up runs
// on the main thread, which is also the page's. Not compiled yet: it waits for a Mac.

#include "../Bridge.h"
#include "../include/sveltynx_audio_api.h"
#include "../nodes/ProcessorNode.h"

#import <Foundation/Foundation.h>

#include <atomic>
#include <memory>
#include <string>

struct SveltynxAudioEngine {
  std::unique_ptr<sveltynx::Bridge> bridge;
  SveltynxAudioEvents events = nullptr;
  void *context = nullptr;
  sveltynx::Message answer;
  /// Set while a drain waits on the main queue, so many wake-ups make one.
  std::shared_ptr<std::atomic<bool>> woken = std::make_shared<std::atomic<bool>>(false);
  /// Cleared when the engine goes, so a drain already queued does nothing.
  std::shared_ptr<std::atomic<bool>> alive = std::make_shared<std::atomic<bool>>(true);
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

SveltynxAudioEngine *sveltynx_audio_engine_create(SveltynxAudioEvents events, void *context) {
  auto *engine = new SveltynxAudioEngine();
  engine->events = events;
  engine->context = context;
  auto woken = engine->woken;
  auto alive = engine->alive;
  engine->bridge = std::make_unique<sveltynx::Bridge>([engine, woken, alive] {
    if (woken->exchange(true)) {
      return;
    }
    dispatch_async(dispatch_get_main_queue(), ^{
      woken->store(false);
      if (!alive->load()) {
        return;
      }
      auto message = engine->bridge->drain();
      if (message.json != "[]") {
        engine->events(engine->context, message.json.data(), message.json.size(), message.bytes.data(), message.bytes.size());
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

} // extern "C"
