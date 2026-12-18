// What plays on macOS, in place of ios/audioapi/ios/core/IOSAudioPlayer.mm, which needs AVAudioSession.
// Each context has an AVAudioEngine of its own, whose source node pulls the graph; the rendering, the
// leftover of a quantum and the output anchor are IOSAudioPlayer's.

#import <AVFoundation/AVFoundation.h>
#import <CoreAudio/CoreAudio.h>

#include <audioapi/core/AudioContext.h>
#include <audioapi/core/AudioPlayer.h>
#include <audioapi/core/utils/Constants.h>
#include <audioapi/utils/AudioBuffer.hpp>
#include <audioapi/utils/Macros.h>

#include <mach/mach_time.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstring>
#include <memory>
#include <mutex>

namespace audioapi {

namespace {

const mach_timebase_info_data_t kHostTimebase = [] {
  mach_timebase_info_data_t timebase{};
  mach_timebase_info(&timebase);
  return timebase;
}();

std::int64_t machTicksToNs(std::int64_t ticks) {
  return static_cast<std::int64_t>(static_cast<__int128>(ticks) * kHostTimebase.numer / kHostTimebase.denom);
}

/// In frames of the device's own rate.
UInt32 preferredIOBufferFramesFor(AudioContextLatencyHint latencyHint) {
  switch (latencyHint) {
    case AudioContextLatencyHint::INTERACTIVE:
      return RENDER_QUANTUM_SIZE;
    case AudioContextLatencyHint::BALANCED:
      return 8 * RENDER_QUANTUM_SIZE;
    case AudioContextLatencyHint::PLAYBACK:
      return 32 * RENDER_QUANTUM_SIZE;
  }
  return RENDER_QUANTUM_SIZE;
}

void zeroOutput(AudioBufferList *outputData, int numFrames) {
  for (UInt32 channel = 0; channel < outputData->mNumberBuffers; ++channel) {
    std::memset(outputData->mBuffers[channel].mData, 0, static_cast<size_t>(numFrames) * sizeof(float));
  }
}

} // namespace

class MacAudioPlayer final : public AudioPlayer, public std::enable_shared_from_this<MacAudioPlayer> {
 public:
  MacAudioPlayer(
      const std::function<void(DSPAudioBuffer *, int)> &renderAudio,
      float sampleRate,
      std::mutex *driverMutex,
      AudioContextLatencyHint latencyHint)
      : AudioPlayer(renderAudio, sampleRate, driverMutex, latencyHint),
        preferredIOBufferFrames_(preferredIOBufferFramesFor(latencyHint)) {
    renderBuffer_ = std::make_unique<DSPAudioBuffer>(RENDER_QUANTUM_SIZE, DEFAULT_CHANNEL_COUNT, sampleRate_);
    MacAudioPlayer *player = this;
    // The engine may call the block after the player is gone, so it reaches the player only through a
    // pass from its own copy of `renderGate_`.
    std::shared_ptr<AudioThreadGate> renderGate = renderGate_;
    renderBlock_ = ^OSStatus(BOOL *, const AudioTimeStamp *timestamp, AVAudioFrameCount frameCount, AudioBufferList *outputData) {
      if (outputData->mNumberBuffers != DEFAULT_CHANNEL_COUNT) {
        return kAudioHardwareBadPropertySizeError;
      }
      const auto pass = renderGate->enter();
      if (!pass.isAdmitted()) {
        zeroOutput(outputData, static_cast<int>(frameCount));
        return noErr;
      }
      player->lastFrameCount_.store(frameCount, std::memory_order_relaxed);
      player->deliverOutputBuffers(outputData, static_cast<int>(frameCount), timestamp);
      return noErr;
    };
  }

  ~MacAudioPlayer() override {
    cleanup();
  }

  DELETE_COPY_AND_MOVE(MacAudioPlayer);

  bool start() override {
    std::scoped_lock lock(engineMutex_);
    if (renderGate_->isArmed() && engine_.isRunning) {
      return true;
    }
    markStarted();
    if (engine_ == nil) {
      build();
    }
    NSError *error = nil;
    [engine_ prepare];
    if (![engine_ startAndReturnError:&error]) {
      NSLog(@"[AudioAPI] The macOS audio engine did not start: %@", error);
      renderGate_->disarm();
      return false;
    }
    flushOverflowNextPull_.store(true, std::memory_order_release);
    renderGate_->arm();
    return true;
  }

  void stop() override {
    renderGate_->disarm();
    std::scoped_lock lock(engineMutex_);
    [engine_ stop];
  }

  bool resume() override {
    return start();
  }

  void suspend() override {
    stop();
  }

  void cleanup() override {
    stop();
    std::scoped_lock lock(engineMutex_);
    if (observer_ != nil) {
      [NSNotificationCenter.defaultCenter removeObserver:observer_];
      observer_ = nil;
    }
    if (engine_ != nil && source_ != nil) {
      [engine_ detachNode:source_];
    }
    source_ = nil;
    engine_ = nil;
  }

  [[nodiscard]] bool isRunning() const override {
    return renderGate_->isArmed() && engine_ != nil && engine_.isRunning;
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
    return presentationLatency() + static_cast<double>(lastFrameCount_.load(std::memory_order_relaxed)) / sampleRate_;
  }

  std::optional<OutputPresentation> getOutputPresentation() override {
    const auto anchor = latestOutputAnchor();
    if (!anchor) {
      return std::nullopt;
    }
    const auto latencyNs = static_cast<std::int64_t>(std::llround(presentationLatency() * 1e9));
    return OutputPresentation{.contextFrame = anchor->contextFrame, .presentationTimeNs = anchor->hostTimeNs + latencyNs};
  }

  /// Mach uptime, which CoreAudio stamps buffers with.
  [[nodiscard]] std::int64_t presentationClockNowNs() const override {
    return machTicksToNs(static_cast<std::int64_t>(mach_absolute_time()));
  }

 private:
  /// @note Under `engineMutex_`.
  void build() {
    engine_ = [AVAudioEngine new];
    AVAudioFormat *format = [[AVAudioFormat alloc] initStandardFormatWithSampleRate:sampleRate_
                                                                           channels:DEFAULT_CHANNEL_COUNT];
    source_ = [[AVAudioSourceNode alloc] initWithFormat:format renderBlock:renderBlock_];
    [engine_ attachNode:source_];
    [engine_ connect:source_ to:engine_.mainMixerNode format:format];
    format_ = format;

    // Asks the device for buffers of the hint's size. The device takes the smallest any of its clients
    // asks for, so this is a wish.
    AudioUnit unit = engine_.outputNode.audioUnit;
    if (unit != nullptr) {
      UInt32 frames = preferredIOBufferFrames_;
      AudioUnitSetProperty(unit, kAudioDevicePropertyBufferFrameSize, kAudioUnitScope_Global, 0, &frames, sizeof(frames));
    }

    // The engine stops when the output device or its format changes; it starts again on the new one.
    std::weak_ptr<MacAudioPlayer> weak = weak_from_this();
    observer_ = [NSNotificationCenter.defaultCenter addObserverForName:AVAudioEngineConfigurationChangeNotification
                                                                object:engine_
                                                                 queue:nil
                                                            usingBlock:^(NSNotification *) {
                                                              // Not on the thread that posts it, which
                                                              // may hold the engine.
                                                              dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
                                                                if (auto player = weak.lock()) {
                                                                  player->restart();
                                                                }
                                                              });
                                                            }];
  }

  void restart() {
    {
      std::scoped_lock lock(engineMutex_);
      if (engine_ == nil || !renderGate_->isArmed()) {
        return;
      }
      [engine_ connect:source_ to:engine_.mainMixerNode format:format_];
      markStarted();
      flushOverflowNextPull_.store(true, std::memory_order_release);
      NSError *error = nil;
      [engine_ prepare];
      if ([engine_ startAndReturnError:&error]) {
        return;
      }
      NSLog(@"[AudioAPI] The macOS audio engine did not start again: %@", error);
      renderGate_->disarm();
    }
    auto context = context_.lock();
    if (driverMutex_ == nullptr || context == nullptr) {
      return;
    }
    std::scoped_lock lock(*driverMutex_);
    if (!context->isClosed() && !isRunning()) {
      context->onStreamFail();
    }
  }

  double presentationLatency() const {
    AVAudioOutputNode *output = engine_.outputNode;
    return output != nil ? output.presentationLatency : 0.0;
  }

  void clearPendingSaved() {
    pendingSavedCount_ = 0;
    pendingSaved_.zero();
  }

  /// @note Audio Thread only. IOSAudioPlayer::deliverOutputBuffers: the graph is pulled in quanta of
  /// RENDER_QUANTUM_SIZE, and what the device did not take of the last one plays first next time.
  void deliverOutputBuffers(AudioBufferList *outputData, int numFrames, const AudioTimeStamp *timestamp) {
    if (flushOverflowNextPull_.exchange(false, std::memory_order_acq_rel)) {
      clearPendingSaved();
    }

    if (timestamp != nullptr && (timestamp->mFlags & kAudioTimeStampHostTimeValid) != 0) {
      publishOutputAnchor(
          {.contextFrame = renderedFrames_ - pendingSavedCount_,
           .hostTimeNs = machTicksToNs(static_cast<std::int64_t>(timestamp->mHostTime)),
           .isValid = true});
    }

    int outPos = 0;
    while (outPos < numFrames) {
      const int need = numFrames - outPos;
      if (pendingSavedCount_ > 0) {
        const int fromPending = std::min(need, pendingSavedCount_);
        for (int ch = 0; ch < DEFAULT_CHANNEL_COUNT; ++ch) {
          float *dst = static_cast<float *>(outputData->mBuffers[ch].mData) + outPos;
          float *buf = pendingSaved_[ch].begin();
          std::memcpy(dst, buf, fromPending * sizeof(float));
          const int remain = pendingSavedCount_ - fromPending;
          if (remain > 0) {
            std::memmove(buf, buf + fromPending, remain * sizeof(float));
          }
        }
        pendingSavedCount_ -= fromPending;
        outPos += fromPending;
        continue;
      }

      renderNormalizedQuantum(RENDER_QUANTUM_SIZE);

      if (need >= RENDER_QUANTUM_SIZE) {
        for (int ch = 0; ch < DEFAULT_CHANNEL_COUNT; ++ch) {
          float *dst = static_cast<float *>(outputData->mBuffers[ch].mData) + outPos;
          std::memcpy(dst, (*renderBuffer_)[ch].begin(), RENDER_QUANTUM_SIZE * sizeof(float));
        }
        outPos += RENDER_QUANTUM_SIZE;
      } else {
        const int tail = RENDER_QUANTUM_SIZE - need;
        for (int ch = 0; ch < DEFAULT_CHANNEL_COUNT; ++ch) {
          float *dst = static_cast<float *>(outputData->mBuffers[ch].mData) + outPos;
          std::memcpy(dst, (*renderBuffer_)[ch].begin(), need * sizeof(float));
        }
        pendingSaved_.copy(*renderBuffer_, need, 0, tail);
        pendingSavedCount_ = tail;
        outPos += need;
      }
    }
  }

  UInt32 preferredIOBufferFrames_;
  AVAudioSourceNodeRenderBlock renderBlock_;
  std::mutex engineMutex_;
  AVAudioEngine *engine_ = nil;
  AVAudioSourceNode *source_ = nil;
  AVAudioFormat *format_ = nil;
  id observer_ = nil;
  std::atomic<AVAudioFrameCount> lastFrameCount_{RENDER_QUANTUM_SIZE};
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
  return std::make_shared<MacAudioPlayer>(renderAudio, sampleRate, driverMutex, latencyHint);
}

} // namespace audioapi
