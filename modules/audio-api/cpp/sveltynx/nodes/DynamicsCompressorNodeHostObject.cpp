#include "DynamicsCompressorNodeHostObject.h"

#include <audioapi/HostObjects/BaseAudioContextHostObject.h>
#include <audioapi/HostObjects/TypedAudioNodePtr.hpp>
#include <audioapi/HostObjects/utils/NodeOptionsParser.h>
#include <audioapi/core/BaseAudioContext.h>

namespace sveltynx {

DynamicsCompressorNodeHostObject::DynamicsCompressorNodeHostObject(
    const std::shared_ptr<audioapi::BaseAudioContext> &context,
    const DynamicsCompressorOptions &options)
    : AudioNodeHostObject(
          context,
          std::make_unique<DynamicsCompressorNode>(context->getSampleRate(), options),
          options),
      compressor_(audioapi::typedAudioNode<DynamicsCompressorNode>(node_)) {
  auto param = [this](const std::shared_ptr<audioapi::AudioParam> &value) {
    return std::make_shared<AudioParamHostObject>(context_, node_, value);
  };
  threshold_ = param(compressor_->threshold());
  knee_ = param(compressor_->knee());
  ratio_ = param(compressor_->ratio());
  attack_ = param(compressor_->attack());
  release_ = param(compressor_->release());

  addGetters(
      JSI_EXPORT_PROPERTY_GETTER(DynamicsCompressorNodeHostObject, threshold),
      JSI_EXPORT_PROPERTY_GETTER(DynamicsCompressorNodeHostObject, knee),
      JSI_EXPORT_PROPERTY_GETTER(DynamicsCompressorNodeHostObject, ratio),
      JSI_EXPORT_PROPERTY_GETTER(DynamicsCompressorNodeHostObject, attack),
      JSI_EXPORT_PROPERTY_GETTER(DynamicsCompressorNodeHostObject, release),
      JSI_EXPORT_PROPERTY_GETTER(DynamicsCompressorNodeHostObject, reduction));
}

jsi::Value DynamicsCompressorNodeHostObject::create(jsi::Runtime &runtime, const jsi::Value *args, size_t count) {
  if (count < 1 || !args[0].isObject()) {
    throw jsi::JSError(runtime, "__createDynamicsCompressor takes a context");
  }
  auto context = args[0].getObject(runtime).getHostObject<audioapi::BaseAudioContextHostObject>(runtime);
  DynamicsCompressorOptions options;
  if (count > 1 && args[1].isObject()) {
    auto object = args[1].getObject(runtime);
    // Only what is given changes the defaults, which differ from other nodes'.
    auto base = audioapi::option_parser::parseAudioNodeOptions(runtime, object);
    if (object.getProperty(runtime, "channelCount").isNumber()) {
      options.channelCount = base.channelCount;
    }
    if (object.getProperty(runtime, "channelCountMode").isString()) {
      options.channelCountMode = base.channelCountMode;
    }
    if (object.getProperty(runtime, "channelInterpretation").isString()) {
      options.channelInterpretation = base.channelInterpretation;
    }
    auto number = [&](const char *name, float &into) {
      auto value = object.getProperty(runtime, name);
      if (value.isNumber()) {
        into = static_cast<float>(value.getNumber());
      }
    };
    number("threshold", options.threshold);
    number("knee", options.knee);
    number("ratio", options.ratio);
    number("attack", options.attack);
    number("release", options.release);
  }
  auto host = std::make_shared<DynamicsCompressorNodeHostObject>(context->getContext(), options);
  return jsi::Object::createFromHostObject(runtime, host);
}

JSI_PROPERTY_GETTER_IMPL(DynamicsCompressorNodeHostObject, threshold) {
  return jsi::Object::createFromHostObject(runtime, threshold_);
}
JSI_PROPERTY_GETTER_IMPL(DynamicsCompressorNodeHostObject, knee) {
  return jsi::Object::createFromHostObject(runtime, knee_);
}
JSI_PROPERTY_GETTER_IMPL(DynamicsCompressorNodeHostObject, ratio) {
  return jsi::Object::createFromHostObject(runtime, ratio_);
}
JSI_PROPERTY_GETTER_IMPL(DynamicsCompressorNodeHostObject, attack) {
  return jsi::Object::createFromHostObject(runtime, attack_);
}
JSI_PROPERTY_GETTER_IMPL(DynamicsCompressorNodeHostObject, release) {
  return jsi::Object::createFromHostObject(runtime, release_);
}
JSI_PROPERTY_GETTER_IMPL(DynamicsCompressorNodeHostObject, reduction) {
  return {static_cast<double>(compressor_->reduction())};
}

} // namespace sveltynx
