#include "DynamicsCompressorNode.h"

#include <audioapi/utils/AudioArray.hpp>
#include <audioapi/utils/AudioBuffer.hpp>

#include <algorithm>
#include <cmath>

namespace sveltynx {

namespace {

constexpr float kSilence = -1000.0f;

float toDecibels(float amplitude) {
  return amplitude > 0.0f ? 20.0f * std::log10(amplitude) : kSilence;
}

} // namespace

DynamicsCompressorNode::DynamicsCompressorNode(float sampleRate, const DynamicsCompressorOptions &options)
    : AudioNode(sampleRate, options),
      threshold_(std::make_shared<AudioParam>(options.threshold, -100.0f, 0.0f, sampleRate)),
      knee_(std::make_shared<AudioParam>(options.knee, 0.0f, 40.0f, sampleRate)),
      ratio_(std::make_shared<AudioParam>(options.ratio, 1.0f, 20.0f, sampleRate)),
      attack_(std::make_shared<AudioParam>(options.attack, 0.0f, 1.0f, sampleRate)),
      release_(std::make_shared<AudioParam>(options.release, 0.0f, 1.0f, sampleRate)) {}

float DynamicsCompressorNode::curve(float level, float threshold, float knee, float ratio) {
  const float half = knee / 2.0f;
  if (level <= threshold - half) {
    return level;
  }
  if (knee > 0.0f && level < threshold + half) {
    const float over = level - threshold + half;
    return level + (1.0f / ratio - 1.0f) * over * over / (2.0f * knee);
  }
  return threshold + (level - threshold) / ratio;
}

void DynamicsCompressorNode::processNode(const RenderQuantum &quantum) {
  // All five are k-rate, as the spec says: one value for the quantum.
  const float threshold = threshold_->processKRateParam(quantum);
  const float knee = knee_->processKRateParam(quantum);
  const float ratio = ratio_->processKRateParam(quantum);
  const float attack = attack_->processKRateParam(quantum);
  const float release = release_->processKRateParam(quantum);

  const float rate = getSampleRate();
  const auto coefficient = [rate](float seconds) {
    return seconds > 0.0f ? std::exp(-1.0f / (seconds * rate)) : 0.0f;
  };
  const float attackCoefficient = coefficient(attack);
  const float releaseCoefficient = coefficient(release);
  // A full-scale signal comes out at full scale again, partly: (1 / gain at 0 dB) ^ 0.6.
  const float makeup = -0.6f * curve(0.0f, threshold, knee, ratio);

  const size_t channels = audioBuffer_->getNumberOfChannels();
  float deepest = 0.0f;
  for (int i = 0; i < quantum.frames; i++) {
    float peak = 0.0f;
    for (size_t channel = 0; channel < channels; channel++) {
      peak = std::max(peak, std::abs((*audioBuffer_->getChannel(channel))[i]));
    }
    const float level = toDecibels(peak);
    const float wanted = level <= kSilence ? 0.0f : curve(level, threshold, knee, ratio) - level;
    // Down quickly with the attack, back up slowly with the release.
    const float smoothing = wanted < envelope_ ? attackCoefficient : releaseCoefficient;
    envelope_ = wanted + smoothing * (envelope_ - wanted);
    deepest = std::min(deepest, envelope_);
    const float gain = std::pow(10.0f, (envelope_ + makeup) / 20.0f);
    for (size_t channel = 0; channel < channels; channel++) {
      (*audioBuffer_->getChannel(channel))[i] *= gain;
    }
  }
  reduction_.store(deepest, std::memory_order_relaxed);
}

} // namespace sveltynx
