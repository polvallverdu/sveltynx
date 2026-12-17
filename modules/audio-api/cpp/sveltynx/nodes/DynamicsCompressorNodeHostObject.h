#pragma once

#include "DynamicsCompressorNode.h"

#include <audioapi/HostObjects/AudioNodeHostObject.h>
#include <audioapi/HostObjects/AudioParamHostObject.h>

#include <memory>

namespace sveltynx {

namespace jsi = facebook::jsi;
using audioapi::AudioParamHostObject;
using audioapi::HostObject;

/// What the page's DynamicsCompressorNode holds: its five params and `reduction`.
class DynamicsCompressorNodeHostObject : public audioapi::AudioNodeHostObject {
 public:
  DynamicsCompressorNodeHostObject(
      const std::shared_ptr<audioapi::BaseAudioContext> &context,
      const DynamicsCompressorOptions &options);

  /// `__createDynamicsCompressor(context, options)`, which the bridge puts on the global object.
  static jsi::Value create(jsi::Runtime &runtime, const jsi::Value *args, size_t count);

  JSI_PROPERTY_GETTER_DECL(threshold);
  JSI_PROPERTY_GETTER_DECL(knee);
  JSI_PROPERTY_GETTER_DECL(ratio);
  JSI_PROPERTY_GETTER_DECL(attack);
  JSI_PROPERTY_GETTER_DECL(release);
  JSI_PROPERTY_GETTER_DECL(reduction);

  [[nodiscard]] size_t getMemoryPressure() const override {
    return AudioNodeHostObject::getMemoryPressure() + 5 * audioapi::kAudioParamBytes;
  }

 private:
  DynamicsCompressorNode *const compressor_;
  std::shared_ptr<AudioParamHostObject> threshold_;
  std::shared_ptr<AudioParamHostObject> knee_;
  std::shared_ptr<AudioParamHostObject> ratio_;
  std::shared_ptr<AudioParamHostObject> attack_;
  std::shared_ptr<AudioParamHostObject> release_;
};

} // namespace sveltynx
