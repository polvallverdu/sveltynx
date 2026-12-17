#pragma once

#include <audioapi/HostObjects/AudioNodeHostObject.h>
#include <audioapi/core/AudioNode.h>
#include <audioapi/types/NodeOptions.h>

#include <array>
#include <functional>
#include <memory>
#include <string>

namespace sveltynx {

namespace jsi = facebook::jsi;
using audioapi::HostObject;

/// One processor of the app's own: a Kotlin class, a Swift class or a C function, found by its name.
class Processor {
 public:
  virtual ~Processor() = default;
  /// On the sound thread. `input` and `output` are different memory.
  virtual void process(const float *const *input, float *const *output, int channels, int frames) = 0;
};

/// How a platform finds a processor by name: null when it has none of that name. On the page's thread.
using ProcessorFinder =
    std::function<std::unique_ptr<Processor>(const std::string &name, const std::string &options, float sampleRate)>;
void setProcessorFinder(ProcessorFinder finder);

/// The node of `new AudioWorkletNode(context, name)`: one input and one output, of as many channels as
/// the input has, up to eight.
class ProcessorNode : public audioapi::AudioNode {
 public:
  static constexpr size_t kMaxChannels = 8;

  ProcessorNode(float sampleRate, const audioapi::AudioNodeOptions &options, std::unique_ptr<Processor> processor);

 protected:
  void processNode(const audioapi::RenderQuantum &quantum) override;

 private:
  std::unique_ptr<Processor> processor_;
  /// A copy of the input, so a processor may write its output while it reads.
  std::array<std::array<float, 128>, kMaxChannels> input_{};
};

class ProcessorNodeHostObject : public audioapi::AudioNodeHostObject {
 public:
  ProcessorNodeHostObject(
      const std::shared_ptr<audioapi::BaseAudioContext> &context,
      const audioapi::AudioNodeOptions &options,
      std::unique_ptr<Processor> processor);

  /// `__createProcessorNode(context, name, optionsJson, nodeOptions)`.
  static jsi::Value create(jsi::Runtime &runtime, const jsi::Value *args, size_t count);
};

} // namespace sveltynx
