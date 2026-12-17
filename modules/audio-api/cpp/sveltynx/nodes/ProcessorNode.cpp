#include "ProcessorNode.h"

#include <audioapi/HostObjects/BaseAudioContextHostObject.h>
#include <audioapi/HostObjects/utils/NodeOptionsParser.h>
#include <audioapi/core/BaseAudioContext.h>
#include <audioapi/core/utils/Constants.h>
#include <audioapi/utils/AudioArray.hpp>
#include <audioapi/utils/AudioBuffer.hpp>

#include <algorithm>
#include <mutex>

namespace sveltynx {

namespace {

std::mutex finderMutex;
ProcessorFinder finder;

} // namespace

void setProcessorFinder(ProcessorFinder value) {
  std::scoped_lock lock(finderMutex);
  finder = std::move(value);
}

ProcessorNode::ProcessorNode(
    float sampleRate,
    const audioapi::AudioNodeOptions &options,
    std::unique_ptr<Processor> processor)
    : AudioNode(sampleRate, options), processor_(std::move(processor)) {}

void ProcessorNode::processNode(const audioapi::RenderQuantum &quantum) {
  const auto channels = std::min(audioBuffer_->getNumberOfChannels(), kMaxChannels);
  const auto frames = std::min(quantum.frames, audioapi::RENDER_QUANTUM_SIZE);
  std::array<const float *, kMaxChannels> input{};
  std::array<float *, kMaxChannels> output{};
  for (size_t channel = 0; channel < channels; channel++) {
    auto *samples = audioBuffer_->getChannel(channel)->begin();
    std::copy_n(samples, frames, input_[channel].begin());
    input[channel] = input_[channel].data();
    output[channel] = samples;
  }
  processor_->process(input.data(), output.data(), static_cast<int>(channels), frames);
}

ProcessorNodeHostObject::ProcessorNodeHostObject(
    const std::shared_ptr<audioapi::BaseAudioContext> &context,
    const audioapi::AudioNodeOptions &options,
    std::unique_ptr<Processor> processor)
    : AudioNodeHostObject(
          context,
          std::make_unique<ProcessorNode>(context->getSampleRate(), options, std::move(processor)),
          options) {}

jsi::Value ProcessorNodeHostObject::create(jsi::Runtime &runtime, const jsi::Value *args, size_t count) {
  if (count < 3 || !args[0].isObject() || !args[1].isString() || !args[2].isString()) {
    throw jsi::JSError(runtime, "__createProcessorNode takes a context, a name and options");
  }
  auto context = args[0].getObject(runtime).getHostObject<audioapi::BaseAudioContextHostObject>(runtime);
  auto name = args[1].getString(runtime).utf8(runtime);
  auto options = args[2].getString(runtime).utf8(runtime);
  audioapi::AudioNodeOptions nodeOptions;
  if (count > 3 && args[3].isObject()) {
    nodeOptions = audioapi::option_parser::parseAudioNodeOptions(runtime, args[3].getObject(runtime));
  }
  std::unique_ptr<Processor> processor;
  {
    std::scoped_lock lock(finderMutex);
    if (finder) {
      processor = finder(name, options, context->getContext()->getSampleRate());
    }
  }
  if (!processor) {
    auto error = jsi::JSError(runtime, "The app has no audio processor named " + name);
    throw error;
  }
  auto host = std::make_shared<ProcessorNodeHostObject>(context->getContext(), nodeOptions, std::move(processor));
  return jsi::Object::createFromHostObject(runtime, host);
}

} // namespace sveltynx
