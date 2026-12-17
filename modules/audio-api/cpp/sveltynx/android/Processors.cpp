// The app's own processors on Android: a Kotlin class that implements dev.sveltynx.audioapi.AudioProcessor,
// or a C function in a library of the app (include/sveltynx_audio_processor.h). Kotlin's
// dev.sveltynx.audioapi.Processors finds them by name in the manifest.

#include "../include/sveltynx_audio_processor.h"
#include "../nodes/ProcessorNode.h"

#include <android/log.h>
#include <dlfcn.h>
#include <jni.h>

#include <atomic>
#include <cstring>
#include <memory>
#include <string>

namespace sveltynx {

namespace {

JavaVM *vm = nullptr;
jclass processors = nullptr;
jmethodID find = nullptr;

/// The JNI of the current thread, which joins the JVM the first time and leaves it when it ends.
JNIEnv *env() {
  struct Attached {
    JNIEnv *env = nullptr;
    bool attachedHere = false;
    ~Attached() {
      if (attachedHere) {
        vm->DetachCurrentThread();
      }
    }
  };
  thread_local Attached attached;
  if (attached.env == nullptr) {
    if (vm->GetEnv(reinterpret_cast<void **>(&attached.env), JNI_VERSION_1_6) != JNI_OK) {
      vm->AttachCurrentThreadAsDaemon(&attached.env, nullptr);
      attached.attachedHere = true;
    }
  }
  return attached.env;
}

class KotlinProcessor final : public Processor {
 public:
  KotlinProcessor(JNIEnv *jni, jobject host) : host_(jni->NewGlobalRef(host)) {
    auto type = jni->GetObjectClass(host);
    run_ = jni->GetMethodID(type, "run", "(II)V");
    auto buffers = [&](const char *name, float **into) {
      auto field = jni->GetFieldID(type, name, "[Ljava/nio/ByteBuffer;");
      auto array = static_cast<jobjectArray>(jni->GetObjectField(host, field));
      for (size_t i = 0; i < ProcessorNode::kMaxChannels; i++) {
        auto buffer = jni->GetObjectArrayElement(array, static_cast<jsize>(i));
        into[i] = static_cast<float *>(jni->GetDirectBufferAddress(buffer));
        jni->DeleteLocalRef(buffer);
      }
    };
    buffers("inputs", input_);
    buffers("outputs", output_);
  }

  ~KotlinProcessor() override {
    env()->DeleteGlobalRef(host_);
  }

  void process(const float *const *input, float *const *output, int channels, int frames) override {
    auto *jni = env();
    for (int channel = 0; channel < channels; channel++) {
      std::memcpy(input_[channel], input[channel], frames * sizeof(float));
    }
    jni->CallVoidMethod(host_, run_, channels, frames);
    if (jni->ExceptionCheck()) {
      // Silence, and one line in the log: the sound thread must not stop.
      jni->ExceptionClear();
      if (!failed_.exchange(true)) {
        __android_log_print(ANDROID_LOG_ERROR, "sveltynx", "An audio processor threw. It gives silence from now on");
      }
    }
    for (int channel = 0; channel < channels; channel++) {
      if (failed_) {
        std::memset(output[channel], 0, frames * sizeof(float));
      } else {
        std::memcpy(output[channel], output_[channel], frames * sizeof(float));
      }
    }
  }

 private:
  jobject host_;
  jmethodID run_ = nullptr;
  float *input_[ProcessorNode::kMaxChannels] = {};
  float *output_[ProcessorNode::kMaxChannels] = {};
  std::atomic<bool> failed_{false};
};

class NativeProcessor final : public Processor {
 public:
  explicit NativeProcessor(SveltynxAudioProcessor processor) : processor_(processor) {}
  ~NativeProcessor() override {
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

std::string text(JNIEnv *jni, jstring value) {
  const char *chars = jni->GetStringUTFChars(value, nullptr);
  std::string out(chars);
  jni->ReleaseStringUTFChars(value, chars);
  return out;
}

std::unique_ptr<Processor> findProcessor(const std::string &name, const std::string &options, float sampleRate) {
  auto *jni = env();
  auto jName = jni->NewStringUTF(name.c_str());
  auto jOptions = jni->NewStringUTF(options.c_str());
  auto found = jni->CallStaticObjectMethod(processors, find, jName, jOptions, static_cast<jfloat>(sampleRate));
  jni->DeleteLocalRef(jName);
  jni->DeleteLocalRef(jOptions);
  if (jni->ExceptionCheck()) {
    auto error = jni->ExceptionOccurred();
    jni->ExceptionClear();
    auto message = static_cast<jstring>(jni->CallObjectMethod(
        error, jni->GetMethodID(jni->FindClass("java/lang/Throwable"), "toString", "()Ljava/lang/String;")));
    throw std::runtime_error("The audio processor " + name + " could not start: " + text(jni, message));
  }
  if (found == nullptr) {
    return nullptr;
  }
  if (jni->IsInstanceOf(found, jni->FindClass("java/lang/String"))) {
    // "library:symbol" of a C function; Kotlin has loaded the library.
    auto where = text(jni, static_cast<jstring>(found));
    auto colon = where.find(':');
    auto library = "lib" + where.substr(0, colon) + ".so";
    auto symbol = where.substr(colon + 1);
    void *handle = dlopen(library.c_str(), RTLD_NOW);
    auto create = handle != nullptr ? reinterpret_cast<SveltynxCreateAudioProcessor>(dlsym(handle, symbol.c_str())) : nullptr;
    if (create == nullptr) {
      throw std::runtime_error("No function " + symbol + " in " + library + " for the audio processor " + name);
    }
    SveltynxAudioProcessor processor{};
    if (create(&processor, options.c_str(), sampleRate) != 0 || processor.process == nullptr) {
      throw std::runtime_error("The audio processor " + name + " could not start");
    }
    return std::make_unique<NativeProcessor>(processor);
  }
  return std::make_unique<KotlinProcessor>(jni, found);
}

} // namespace

/// From JNI_OnLoad, on a thread that sees the app's classes.
void startProcessors(JavaVM *javaVm, JNIEnv *jni) {
  vm = javaVm;
  auto type = jni->FindClass("dev/sveltynx/audioapi/Processors");
  processors = static_cast<jclass>(jni->NewGlobalRef(type));
  find = jni->GetStaticMethodID(processors, "find", "(Ljava/lang/String;Ljava/lang/String;F)Ljava/lang/Object;");
  setProcessorFinder(findProcessor);
}

} // namespace sveltynx
