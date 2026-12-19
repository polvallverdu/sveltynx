// The Windows half of the engine's C API (include/sveltynx_audio_api.h and sveltynx_audio_api_windows.h).
// As macos/Engine.mm: each context plays through a WASAPI stream of its own (WasapiAudioPlayer.cpp), and
// the output device's rate is there too.
//
// sveltynx_audio_engine_create drains on the thread that created the engine, which must pump messages,
// through a message-only window: Windows' counterpart of the main queue. The desktop host uses
// sveltynx_audio_engine_create_waking instead.

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>

#include "../Bridge.h"
#include "../nodes/ProcessorNode.h"
#include "sveltynx_audio_api_windows.h"

#include <atomic>
#include <memory>
#include <string>
#include <string_view>

#pragma comment(lib, "user32.lib")

struct SveltynxAudioEngine {
  std::unique_ptr<sveltynx::Bridge> bridge;
  sveltynx::Message answer;
  sveltynx::Message drained;
  /// Set while a drain is asked for, so many wake-ups make one.
  std::shared_ptr<std::atomic<bool>> woken = std::make_shared<std::atomic<bool>>(false);
  /// Cleared when the engine goes, so a drain already asked for does nothing.
  std::shared_ptr<std::atomic<bool>> alive = std::make_shared<std::atomic<bool>>(true);
  /// For sveltynx_audio_engine_create, whose drains run on the thread that made the engine.
  SveltynxAudioEvents events = nullptr;
  void *context = nullptr;
  HWND window = nullptr;
};

namespace {

constexpr UINT kDrainMessage = WM_APP + 0x5A;
constexpr wchar_t kWindowClass[] = L"SveltynxAudioApiEvents";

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

HINSTANCE thisModule() {
  HMODULE module = nullptr;
  GetModuleHandleExW(
      GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
      reinterpret_cast<LPCWSTR>(&thisModule),
      &module);
  return module;
}

LRESULT CALLBACK eventsWindowProc(HWND window, UINT message, WPARAM wParam, LPARAM lParam) {
  if (message != kDrainMessage) {
    return DefWindowProcW(window, message, wParam, lParam);
  }
  auto *engine = reinterpret_cast<SveltynxAudioEngine *>(GetWindowLongPtrW(window, GWLP_USERDATA));
  if (engine == nullptr || !engine->alive->load()) {
    return 0;
  }
  const char *json;
  size_t jsonSize;
  const uint8_t *bytes;
  size_t size;
  sveltynx_audio_engine_drain(engine, &json, &jsonSize, &bytes, &size);
  if (std::string_view(json, jsonSize) != "[]") {
    engine->events(engine->context, json, jsonSize, bytes, size);
  }
  return 0;
}

HWND createEventsWindow(SveltynxAudioEngine *engine) {
  static const ATOM registered = [] {
    WNDCLASSEXW windowClass{};
    windowClass.cbSize = sizeof(windowClass);
    windowClass.lpfnWndProc = eventsWindowProc;
    windowClass.hInstance = thisModule();
    windowClass.lpszClassName = kWindowClass;
    return RegisterClassExW(&windowClass);
  }();
  if (registered == 0) {
    return nullptr;
  }
  HWND window = CreateWindowExW(0, kWindowClass, L"", 0, 0, 0, 0, 0, HWND_MESSAGE, nullptr, thisModule(), nullptr);
  if (window != nullptr) {
    SetWindowLongPtrW(window, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(engine));
  }
  return window;
}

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
  engine->window = createEventsWindow(engine);
  auto woken = engine->woken;
  auto alive = engine->alive;
  HWND window = engine->window;
  engine->bridge = std::make_unique<sveltynx::Bridge>([window, woken, alive] {
    if (!alive->load() || woken->exchange(true)) {
      return;
    }
    if (window == nullptr || !PostMessageW(window, kDrainMessage, 0, 0)) {
      woken->store(false);
    }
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
  if (engine->window != nullptr) {
    // On the thread that made it, as sveltynx_audio_engine_create's contract has it.
    SetWindowLongPtrW(engine->window, GWLP_USERDATA, 0);
    DestroyWindow(engine->window);
  }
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
