#pragma once

#include <audioapi/core/AudioNode.h>
#include <audioapi/core/AudioParam.h>
#include <audioapi/types/NodeOptions.h>

#include <atomic>
#include <memory>

namespace sveltynx {

using audioapi::AudioParam;
using audioapi::RenderQuantum;

struct DynamicsCompressorOptions : audioapi::AudioNodeOptions {
  float threshold = -24.0f;
  float knee = 30.0f;
  float ratio = 12.0f;
  float attack = 0.003f;
  float release = 0.25f;

  DynamicsCompressorOptions() {
    channelCount = 2;
    channelCountMode = audioapi::ChannelCountMode::CLAMPED_MAX;
  }
};

/// The Web Audio API's DynamicsCompressorNode, which react-native-audio-api does not have. It follows
/// the spec's curve: a soft knee around the threshold, the ratio above it, a gain that follows the
/// loudest channel with the attack and release times, and the automatic makeup gain. It has no
/// look-ahead, so a sharp attack can pass a little louder than in a browser.
/// https://webaudio.github.io/web-audio-api/#DynamicsCompressorOptions-processing
class DynamicsCompressorNode : public audioapi::AudioNode {
 public:
  DynamicsCompressorNode(float sampleRate, const DynamicsCompressorOptions &options);

  [[nodiscard]] std::shared_ptr<AudioParam> threshold() const {
    return threshold_;
  }
  [[nodiscard]] std::shared_ptr<AudioParam> knee() const {
    return knee_;
  }
  [[nodiscard]] std::shared_ptr<AudioParam> ratio() const {
    return ratio_;
  }
  [[nodiscard]] std::shared_ptr<AudioParam> attack() const {
    return attack_;
  }
  [[nodiscard]] std::shared_ptr<AudioParam> release() const {
    return release_;
  }
  /// How many decibels the gain is down, as the spec's `reduction`: zero or less.
  [[nodiscard]] float reduction() const {
    return reduction_.load(std::memory_order_relaxed);
  }

  /// The curve: what a level in decibels comes out as, before the makeup gain.
  static float curve(float level, float threshold, float knee, float ratio);

 protected:
  void processNode(const RenderQuantum &quantum) override;

 private:
  const std::shared_ptr<AudioParam> threshold_;
  const std::shared_ptr<AudioParam> knee_;
  const std::shared_ptr<AudioParam> ratio_;
  const std::shared_ptr<AudioParam> attack_;
  const std::shared_ptr<AudioParam> release_;
  /// The gain change now, in decibels, which moves toward what the curve wants.
  float envelope_ = 0.0f;
  std::atomic<float> reduction_{0.0f};
};

} // namespace sveltynx
