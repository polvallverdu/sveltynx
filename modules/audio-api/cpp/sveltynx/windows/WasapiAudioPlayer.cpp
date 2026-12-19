// What plays on Windows, in place of ios/audioapi/ios/core/IOSAudioPlayer.mm and macos/MacAudioPlayer.mm.
// Each context has a WASAPI stream of its own on the default output device: shared mode, event driven,
// in 32-bit float stereo at the context's rate. AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM has Windows' audio
// engine convert that to the device's mix format, so a context may run at any rate. A thread of the
// player's, in the "Pro Audio" MMCSS class, waits for the device's events and pulls the graph; the
// rendering, the leftover of a quantum and the output anchor are MacAudioPlayer's.
//
// The stream follows the default device: when it changes, or the device goes away, the thread opens a
// new stream on the one that is the default now. When there is none, the context hears onStreamFail.
//
// WASAPI directly rather than miniaudio's backend: the engine's miniaudio is built with MA_NO_DEVICE_IO
// (utils/MiniaudioImplementation.cpp), and driving IAudioClient here keeps its timing (padding, stream
// latency) at hand for the output anchor.

#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>

#include <audioclient.h>
#include <avrt.h>
#include <mmdeviceapi.h>
#include <mmreg.h>
#include <ks.h>
#include <ksmedia.h>

#include <audioapi/core/AudioContext.h>
#include <audioapi/core/AudioPlayer.h>
#include <audioapi/core/utils/Constants.h>
#include <audioapi/utils/AudioBuffer.hpp>
#include <audioapi/utils/Macros.h>

#include "sveltynx_audio_api_windows.h"

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <future>
#include <memory>
#include <mutex>
#include <thread>

#pragma comment(lib, "ole32.lib")
#pragma comment(lib, "avrt.lib")

namespace {

/// Every frame a WASAPI stream of this process took from a graph.
std::atomic<std::uint64_t> renderedFramesTotal{0};

constexpr REFERENCE_TIME kHundredNsPerSecond = 10'000'000;

template <typename T>
void release(T *&pointer) {
  if (pointer != nullptr) {
    pointer->Release();
    pointer = nullptr;
  }
}

/// COM for the calling thread, undone at scope's end when this call did it.
class ComScope {
 public:
  ComScope() : result_(CoInitializeEx(nullptr, COINIT_MULTITHREADED)) {}
  ~ComScope() {
    if (SUCCEEDED(result_)) {
      CoUninitialize();
    }
  }
  ComScope(const ComScope &) = delete;
  ComScope &operator=(const ComScope &) = delete;

 private:
  HRESULT result_;
};

/// Signals `event` when the default render device changes. Its own COM object, refcounted: Windows
/// may call it after it is unregistered.
class DeviceWatcher final : public IMMNotificationClient {
 public:
  explicit DeviceWatcher(HANDLE event) : event_(event) {}

  ULONG STDMETHODCALLTYPE AddRef() override {
    return ++references_;
  }
  ULONG STDMETHODCALLTYPE Release() override {
    const ULONG left = --references_;
    if (left == 0) {
      delete this;
    }
    return left;
  }
  HRESULT STDMETHODCALLTYPE QueryInterface(REFIID iid, void **into) override {
    if (iid == __uuidof(IUnknown) || iid == __uuidof(IMMNotificationClient)) {
      *into = static_cast<IMMNotificationClient *>(this);
      AddRef();
      return S_OK;
    }
    *into = nullptr;
    return E_NOINTERFACE;
  }

  HRESULT STDMETHODCALLTYPE OnDefaultDeviceChanged(EDataFlow flow, ERole role, LPCWSTR) override {
    if (flow == eRender && role == eConsole) {
      SetEvent(event_);
    }
    return S_OK;
  }
  HRESULT STDMETHODCALLTYPE OnDeviceStateChanged(LPCWSTR, DWORD) override {
    return S_OK;
  }
  HRESULT STDMETHODCALLTYPE OnDeviceAdded(LPCWSTR) override {
    return S_OK;
  }
  HRESULT STDMETHODCALLTYPE OnDeviceRemoved(LPCWSTR) override {
    return S_OK;
  }
  HRESULT STDMETHODCALLTYPE OnPropertyValueChanged(LPCWSTR, const PROPERTYKEY) override {
    return S_OK;
  }

 private:
  ~DeviceWatcher() = default;
  std::atomic<ULONG> references_{1};
  HANDLE event_;
};

} // namespace

namespace audioapi {

namespace {

/// The buffer the hint asks of WASAPI, or 0 for the engine's smallest.
REFERENCE_TIME bufferDurationFor(AudioContextLatencyHint latencyHint, float sampleRate) {
  int frames = 0;
  switch (latencyHint) {
    case AudioContextLatencyHint::INTERACTIVE:
      return 0;
    case AudioContextLatencyHint::BALANCED:
      frames = 8 * RENDER_QUANTUM_SIZE;
      break;
    case AudioContextLatencyHint::PLAYBACK:
      frames = 32 * RENDER_QUANTUM_SIZE;
      break;
  }
  return static_cast<REFERENCE_TIME>(std::llround(frames * static_cast<double>(kHundredNsPerSecond) / sampleRate));
}

} // namespace

class WasapiAudioPlayer final : public AudioPlayer, public std::enable_shared_from_this<WasapiAudioPlayer> {
 public:
  WasapiAudioPlayer(
      const std::function<void(DSPAudioBuffer *, int)> &renderAudio,
      float sampleRate,
      std::mutex *driverMutex,
      AudioContextLatencyHint latencyHint)
      : AudioPlayer(renderAudio, sampleRate, driverMutex, latencyHint),
        bufferDuration_(bufferDurationFor(latencyHint, sampleRate)),
        stopEvent_(CreateEventW(nullptr, TRUE, FALSE, nullptr)),
        deviceChangedEvent_(CreateEventW(nullptr, FALSE, FALSE, nullptr)) {
    renderBuffer_ = std::make_unique<DSPAudioBuffer>(RENDER_QUANTUM_SIZE, DEFAULT_CHANNEL_COUNT, sampleRate_);
  }

  ~WasapiAudioPlayer() override {
    cleanup();
    CloseHandle(stopEvent_);
    CloseHandle(deviceChangedEvent_);
  }

  DELETE_COPY_AND_MOVE(WasapiAudioPlayer);

  bool start() override {
    std::scoped_lock lock(controlMutex_);
    if (renderGate_->isArmed() && streaming_.load(std::memory_order_acquire)) {
      return true;
    }
    // A thread whose stream failed has ended, or is about to.
    joinThread();
    markStarted();
    flushOverflowNextPull_.store(true, std::memory_order_release);
    ResetEvent(stopEvent_);
    ResetEvent(deviceChangedEvent_);
    std::promise<bool> opened;
    auto result = opened.get_future();
    thread_ = std::thread([this, opened = std::move(opened)]() mutable { run(opened); });
    if (!result.get()) {
      joinThread();
      renderGate_->disarm();
      return false;
    }
    renderGate_->arm();
    return true;
  }

  void stop() override {
    renderGate_->disarm();
    std::scoped_lock lock(controlMutex_);
    joinThread();
  }

  bool resume() override {
    return start();
  }

  void suspend() override {
    stop();
  }

  void cleanup() override {
    stop();
  }

  [[nodiscard]] bool isRunning() const override {
    return renderGate_->isArmed() && streaming_.load(std::memory_order_acquire);
  }

  [[nodiscard]] double getBaseLatency() const override {
    if (!isRunning()) {
      return 0.0;
    }
    return static_cast<double>(RENDER_QUANTUM_SIZE) / static_cast<double>(sampleRate_);
  }

  [[nodiscard]] double getOutputLatency() const override {
    if (!isRunning()) {
      return 0.0;
    }
    return presentationLatency() +
        static_cast<double>(lastFrameCount_.load(std::memory_order_relaxed)) / sampleRate_;
  }

  std::optional<OutputPresentation> getOutputPresentation() override {
    const auto anchor = latestOutputAnchor();
    if (!anchor) {
      return std::nullopt;
    }
    const auto latencyNs = static_cast<std::int64_t>(std::llround(presentationLatency() * 1e9));
    return OutputPresentation{.contextFrame = anchor->contextFrame, .presentationTimeNs = anchor->hostTimeNs + latencyNs};
  }

 private:
  /// One open stream on one device. The render thread's alone.
  struct Stream {
    IMMDevice *device = nullptr;
    IAudioClient *client = nullptr;
    IAudioRenderClient *render = nullptr;
    HANDLE event = nullptr;
    UINT32 bufferFrames = 0;

    ~Stream() {
      if (client != nullptr) {
        client->Stop();
      }
      release(render);
      release(client);
      release(device);
      if (event != nullptr) {
        CloseHandle(event);
      }
    }
  };

  /// @note Under `controlMutex_`.
  void joinThread() {
    if (!thread_.joinable()) {
      return;
    }
    SetEvent(stopEvent_);
    thread_.join();
  }

  double presentationLatency() const {
    return static_cast<double>(streamLatency_.load(std::memory_order_relaxed)) / kHundredNsPerSecond;
  }

  HRESULT open(IMMDeviceEnumerator *enumerator, Stream &stream) {
    HRESULT result = enumerator->GetDefaultAudioEndpoint(eRender, eConsole, &stream.device);
    if (FAILED(result)) {
      return result;
    }
    result = stream.device->Activate(
        __uuidof(IAudioClient), CLSCTX_ALL, nullptr, reinterpret_cast<void **>(&stream.client));
    if (FAILED(result)) {
      return result;
    }
    WAVEFORMATEXTENSIBLE format{};
    format.Format.wFormatTag = WAVE_FORMAT_EXTENSIBLE;
    format.Format.nChannels = DEFAULT_CHANNEL_COUNT;
    format.Format.nSamplesPerSec = static_cast<DWORD>(std::lround(sampleRate_));
    format.Format.wBitsPerSample = 32;
    format.Format.nBlockAlign = DEFAULT_CHANNEL_COUNT * sizeof(float);
    format.Format.nAvgBytesPerSec = format.Format.nSamplesPerSec * format.Format.nBlockAlign;
    format.Format.cbSize = sizeof(WAVEFORMATEXTENSIBLE) - sizeof(WAVEFORMATEX);
    format.Samples.wValidBitsPerSample = 32;
    format.dwChannelMask = SPEAKER_FRONT_LEFT | SPEAKER_FRONT_RIGHT;
    format.SubFormat = KSDATAFORMAT_SUBTYPE_IEEE_FLOAT;
    // The engine converts the rate and the channels to the device's.
    const DWORD flags = AUDCLNT_STREAMFLAGS_EVENTCALLBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM |
        AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY | AUDCLNT_STREAMFLAGS_NOPERSIST;
    result = stream.client->Initialize(
        AUDCLNT_SHAREMODE_SHARED, flags, bufferDuration_, 0, reinterpret_cast<WAVEFORMATEX *>(&format), nullptr);
    if (FAILED(result)) {
      return result;
    }
    stream.event = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    if (stream.event == nullptr) {
      return HRESULT_FROM_WIN32(GetLastError());
    }
    if (FAILED(result = stream.client->SetEventHandle(stream.event)) ||
        FAILED(result = stream.client->GetBufferSize(&stream.bufferFrames)) ||
        FAILED(
            result = stream.client->GetService(__uuidof(IAudioRenderClient), reinterpret_cast<void **>(&stream.render)))) {
      return result;
    }
    REFERENCE_TIME latency = 0;
    if (SUCCEEDED(stream.client->GetStreamLatency(&latency))) {
      streamLatency_.store(latency, std::memory_order_relaxed);
    }
    // Silence first, so the device does not start on an empty buffer.
    BYTE *data = nullptr;
    if (SUCCEEDED(stream.render->GetBuffer(stream.bufferFrames, &data))) {
      stream.render->ReleaseBuffer(stream.bufferFrames, AUDCLNT_BUFFERFLAGS_SILENT);
    }
    return stream.client->Start();
  }

  /// Opens a stream, trying a few times: a device that went away may take a moment to be replaced.
  HRESULT openWithRetries(IMMDeviceEnumerator *enumerator, std::unique_ptr<Stream> &stream, int attempts) {
    HRESULT result = E_FAIL;
    for (int attempt = 0; attempt < attempts; ++attempt) {
      stream = std::make_unique<Stream>();
      result = open(enumerator, *stream);
      if (SUCCEEDED(result)) {
        return result;
      }
      stream.reset();
      if (attempt + 1 < attempts && WaitForSingleObject(stopEvent_, 250) == WAIT_OBJECT_0) {
        break;
      }
    }
    return result;
  }

  /// The render thread: opens the stream, says whether it did, and feeds the device until stopped.
  void run(std::promise<bool> &opened) {
    ComScope com;
    DWORD taskIndex = 0;
    HANDLE task = AvSetMmThreadCharacteristicsW(L"Pro Audio", &taskIndex);

    IMMDeviceEnumerator *enumerator = nullptr;
    HRESULT result = CoCreateInstance(
        __uuidof(MMDeviceEnumerator),
        nullptr,
        CLSCTX_ALL,
        __uuidof(IMMDeviceEnumerator),
        reinterpret_cast<void **>(&enumerator));
    DeviceWatcher *watcher = nullptr;
    std::unique_ptr<Stream> stream;
    if (SUCCEEDED(result)) {
      watcher = new DeviceWatcher(deviceChangedEvent_);
      if (FAILED(enumerator->RegisterEndpointNotificationCallback(watcher))) {
        release(watcher);
      }
      result = openWithRetries(enumerator, stream, 1);
    }
    if (FAILED(result)) {
      std::fprintf(stderr, "[AudioAPI] The WASAPI stream did not open (0x%08lx)\n", static_cast<unsigned long>(result));
    }
    streaming_.store(SUCCEEDED(result), std::memory_order_release);
    opened.set_value(SUCCEEDED(result));

    bool failed = false;
    while (stream) {
      const HANDLE events[] = {stopEvent_, deviceChangedEvent_, stream->event};
      const DWORD woken = WaitForMultipleObjects(3, events, FALSE, 2000);
      if (woken == WAIT_OBJECT_0) {
        break;
      }
      bool reopen = woken == WAIT_OBJECT_0 + 1;
      if (woken == WAIT_OBJECT_0 + 2) {
        result = feed(*stream);
        reopen = result == AUDCLNT_E_DEVICE_INVALIDATED || result == AUDCLNT_E_SERVICE_NOT_RUNNING;
        if (FAILED(result) && !reopen) {
          std::fprintf(stderr, "[AudioAPI] The WASAPI stream failed (0x%08lx)\n", static_cast<unsigned long>(result));
          failed = true;
          break;
        }
      }
      if (reopen) {
        streaming_.store(false, std::memory_order_release);
        stream.reset();
        markStarted();
        flushOverflowNextPull_.store(true, std::memory_order_release);
        result = openWithRetries(enumerator, stream, 8);
        if (FAILED(result)) {
          if (WaitForSingleObject(stopEvent_, 0) != WAIT_OBJECT_0) {
            std::fprintf(
                stderr, "[AudioAPI] The WASAPI stream did not open again (0x%08lx)\n", static_cast<unsigned long>(result));
            failed = true;
          }
          break;
        }
        streaming_.store(true, std::memory_order_release);
      }
    }

    streaming_.store(false, std::memory_order_release);
    stream.reset();
    if (enumerator != nullptr && watcher != nullptr) {
      enumerator->UnregisterEndpointNotificationCallback(watcher);
    }
    release(watcher);
    release(enumerator);
    if (task != nullptr) {
      AvRevertMmThreadCharacteristics(task);
    }
    if (failed) {
      reportFailure();
    }
  }

  /// The context hears that its stream is gone, from a thread of its own: whoever stops the player
  /// holds the driver's lock while it waits for this one.
  void reportFailure() {
    renderGate_->disarm();
    std::weak_ptr<WasapiAudioPlayer> weak = weak_from_this();
    std::thread([weak] {
      auto player = weak.lock();
      if (!player) {
        return;
      }
      auto context = player->context_.lock();
      if (player->driverMutex_ == nullptr || context == nullptr) {
        return;
      }
      std::scoped_lock lock(*player->driverMutex_);
      if (!context->isClosed() && !player->isRunning()) {
        context->onStreamFail();
      }
    }).detach();
  }

  /// Fills what the device has room for.
  HRESULT feed(Stream &stream) {
    UINT32 padding = 0;
    HRESULT result = stream.client->GetCurrentPadding(&padding);
    if (FAILED(result)) {
      return result;
    }
    const UINT32 frames = stream.bufferFrames - padding;
    if (frames == 0) {
      return S_OK;
    }
    BYTE *data = nullptr;
    result = stream.render->GetBuffer(frames, &data);
    if (FAILED(result)) {
      return result;
    }
    const auto pass = renderGate_->enter();
    if (!pass.isAdmitted()) {
      return stream.render->ReleaseBuffer(frames, AUDCLNT_BUFFERFLAGS_SILENT);
    }
    lastFrameCount_.store(stream.bufferFrames, std::memory_order_relaxed);
    // What is written now plays after what the device still holds.
    const auto queuedNs =
        static_cast<std::int64_t>(std::llround(static_cast<double>(padding) * 1e9 / static_cast<double>(sampleRate_)));
    deliverOutputBuffers(reinterpret_cast<float *>(data), static_cast<int>(frames), steadyClockNowNs() + queuedNs);
    renderedFramesTotal.fetch_add(frames, std::memory_order_relaxed);
    return stream.render->ReleaseBuffer(frames, 0);
  }

  void clearPendingSaved() {
    pendingSavedCount_ = 0;
    pendingSaved_.zero();
  }

  /// @note Audio Thread only. MacAudioPlayer::deliverOutputBuffers, into one interleaved buffer: the graph
  /// is pulled in quanta of RENDER_QUANTUM_SIZE, and what the device did not take of the last one plays
  /// first next time.
  void deliverOutputBuffers(float *output, int numFrames, std::int64_t hostTimeNs) {
    if (flushOverflowNextPull_.exchange(false, std::memory_order_acq_rel)) {
      clearPendingSaved();
    }

    publishOutputAnchor({.contextFrame = renderedFrames_ - pendingSavedCount_, .hostTimeNs = hostTimeNs, .isValid = true});

    const auto interleave = [output](const DSPAudioBuffer &source, int from, int to, int count) {
      for (int ch = 0; ch < DEFAULT_CHANNEL_COUNT; ++ch) {
        const float *samples = source[ch].begin() + from;
        float *destination = output + static_cast<ptrdiff_t>(to) * DEFAULT_CHANNEL_COUNT + ch;
        for (int frame = 0; frame < count; ++frame) {
          destination[static_cast<ptrdiff_t>(frame) * DEFAULT_CHANNEL_COUNT] = samples[frame];
        }
      }
    };

    int outPos = 0;
    while (outPos < numFrames) {
      const int need = numFrames - outPos;
      if (pendingSavedCount_ > 0) {
        const int fromPending = std::min(need, pendingSavedCount_);
        interleave(pendingSaved_, 0, outPos, fromPending);
        const int remain = pendingSavedCount_ - fromPending;
        if (remain > 0) {
          for (int ch = 0; ch < DEFAULT_CHANNEL_COUNT; ++ch) {
            float *buf = pendingSaved_[ch].begin();
            std::memmove(buf, buf + fromPending, remain * sizeof(float));
          }
        }
        pendingSavedCount_ -= fromPending;
        outPos += fromPending;
        continue;
      }

      renderNormalizedQuantum(RENDER_QUANTUM_SIZE);

      if (need >= RENDER_QUANTUM_SIZE) {
        interleave(*renderBuffer_, 0, outPos, RENDER_QUANTUM_SIZE);
        outPos += RENDER_QUANTUM_SIZE;
      } else {
        const int tail = RENDER_QUANTUM_SIZE - need;
        interleave(*renderBuffer_, 0, outPos, need);
        pendingSaved_.copy(*renderBuffer_, need, 0, tail);
        pendingSavedCount_ = tail;
        outPos += need;
      }
    }
  }

  REFERENCE_TIME bufferDuration_;
  /// Set to stop the render thread; reset when it starts.
  HANDLE stopEvent_;
  /// Set by the DeviceWatcher when the default output device changes.
  HANDLE deviceChangedEvent_;
  std::mutex controlMutex_;
  std::thread thread_;
  /// Whether the render thread has a stream running.
  std::atomic<bool> streaming_{false};
  std::atomic<REFERENCE_TIME> streamLatency_{0};
  std::atomic<UINT32> lastFrameCount_{RENDER_QUANTUM_SIZE};
  /// Set on start; the audio thread then drops what was left of the last quantum.
  std::atomic<bool> flushOverflowNextPull_{false};
  int pendingSavedCount_{0};
  DSPAudioBuffer pendingSaved_{RENDER_QUANTUM_SIZE, DEFAULT_CHANNEL_COUNT, sampleRate_};
};

std::shared_ptr<AudioPlayer> createPlatformAudioPlayer(
    const std::function<void(DSPAudioBuffer *, int)> &renderAudio,
    float sampleRate,
    std::mutex *driverMutex,
    AudioContextLatencyHint latencyHint,
    AndroidOutputProfile /*outputProfile*/) {
  return std::make_shared<WasapiAudioPlayer>(renderAudio, sampleRate, driverMutex, latencyHint);
}

} // namespace audioapi

extern "C" uint64_t sveltynx_audio_rendered_frames(void) {
  return renderedFramesTotal.load(std::memory_order_relaxed);
}

extern "C" double sveltynx_audio_output_sample_rate(void) {
  ComScope com;
  IMMDeviceEnumerator *enumerator = nullptr;
  IMMDevice *device = nullptr;
  IAudioClient *client = nullptr;
  WAVEFORMATEX *format = nullptr;
  double rate = 0;
  if (SUCCEEDED(CoCreateInstance(
          __uuidof(MMDeviceEnumerator),
          nullptr,
          CLSCTX_ALL,
          __uuidof(IMMDeviceEnumerator),
          reinterpret_cast<void **>(&enumerator))) &&
      SUCCEEDED(enumerator->GetDefaultAudioEndpoint(eRender, eConsole, &device)) &&
      SUCCEEDED(device->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, reinterpret_cast<void **>(&client))) &&
      SUCCEEDED(client->GetMixFormat(&format))) {
    rate = format->nSamplesPerSec;
  }
  CoTaskMemFree(format);
  release(client);
  release(device);
  release(enumerator);
  return rate;
}
