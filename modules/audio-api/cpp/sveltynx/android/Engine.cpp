// The JNI half of dev.sveltynx.audioapi.Engine. Everything but the wake-up runs on the main thread,
// which is also the thread of the page's JavaScript.

#include "../Bridge.h"

#include <audioapi/android/system/NativeFileInfo.hpp>

#include <android/log.h>
#include <android/looper.h>
#include <fcntl.h>
#include <jni.h>
#include <unistd.h>

#include <atomic>
#include <memory>

namespace sveltynx {
void startProcessors(JavaVM *javaVm, JNIEnv *jni);
} // namespace sveltynx

namespace {

JavaVM *vm = nullptr;

struct Engine {
  std::unique_ptr<sveltynx::Bridge> bridge;
  std::vector<uint8_t> lastBytes;
  jobject owner = nullptr;
  jmethodID onEvents = nullptr;
  ALooper *looper = nullptr;
  int pipe[2] = {-1, -1};
  std::atomic<bool> woken{false};
};

jbyteArray toJava(JNIEnv *env, const std::string &text) {
  auto array = env->NewByteArray(static_cast<jsize>(text.size()));
  env->SetByteArrayRegion(array, 0, static_cast<jsize>(text.size()), reinterpret_cast<const jbyte *>(text.data()));
  return array;
}

jbyteArray toJava(JNIEnv *env, const std::vector<uint8_t> &bytes) {
  auto array = env->NewByteArray(static_cast<jsize>(bytes.size()));
  env->SetByteArrayRegion(array, 0, static_cast<jsize>(bytes.size()), reinterpret_cast<const jbyte *>(bytes.data()));
  return array;
}

std::vector<uint8_t> fromJava(JNIEnv *env, jbyteArray array) {
  if (array == nullptr) {
    return {};
  }
  std::vector<uint8_t> bytes(env->GetArrayLength(array));
  env->GetByteArrayRegion(array, 0, static_cast<jsize>(bytes.size()), reinterpret_cast<jbyte *>(bytes.data()));
  return bytes;
}

/// On the main thread, when the bridge asked to be woken: hands what settled to Kotlin.
int onWake(int fd, int, void *data) {
  auto *engine = static_cast<Engine *>(data);
  char drained[64];
  while (read(fd, drained, sizeof(drained)) > 0) {
  }
  engine->woken.store(false);
  JNIEnv *env = nullptr;
  if (vm->GetEnv(reinterpret_cast<void **>(&env), JNI_VERSION_1_6) != JNI_OK) {
    return 1;
  }
  auto message = engine->bridge->drain();
  if (message.json == "[]") {
    return 1;
  }
  auto json = toJava(env, message.json);
  auto bytes = toJava(env, message.bytes);
  env->CallVoidMethod(engine->owner, engine->onEvents, json, bytes);
  if (env->ExceptionCheck()) {
    env->ExceptionDescribe();
    env->ExceptionClear();
  }
  env->DeleteLocalRef(json);
  env->DeleteLocalRef(bytes);
  return 1;
}

} // namespace

extern "C" {

JNIEXPORT jint JNI_OnLoad(JavaVM *javaVm, void *) {
  vm = javaVm;
  JNIEnv *env = nullptr;
  if (javaVm->GetEnv(reinterpret_cast<void **>(&env), JNI_VERSION_1_6) == JNI_OK) {
    sveltynx::startProcessors(javaVm, env);
  }
  return JNI_VERSION_1_6;
}

JNIEXPORT void JNICALL Java_dev_sveltynx_audioapi_Engine_setDirs(JNIEnv *env, jclass, jstring files, jstring cache) {
  auto text = [env](jstring value) {
    const char *chars = env->GetStringUTFChars(value, nullptr);
    std::string out(chars);
    env->ReleaseStringUTFChars(value, chars);
    return out;
  };
  audioapi::NativeFileInfo::setDirs(text(files), text(cache));
}

JNIEXPORT jlong JNICALL Java_dev_sveltynx_audioapi_Engine_create(JNIEnv *env, jobject self) {
  auto *engine = new Engine();
  engine->owner = env->NewGlobalRef(self);
  engine->onEvents = env->GetMethodID(env->GetObjectClass(self), "onEvents", "([B[B)V");
  engine->looper = ALooper_forThread();
  if (engine->looper == nullptr || ::pipe2(engine->pipe, O_NONBLOCK | O_CLOEXEC) != 0) {
    env->DeleteGlobalRef(engine->owner);
    delete engine;
    env->ThrowNew(env->FindClass("java/lang/IllegalStateException"), "The audio engine starts only on a thread with a looper");
    return 0;
  }
  ALooper_acquire(engine->looper);
  ALooper_addFd(engine->looper, engine->pipe[0], ALOOPER_POLL_CALLBACK, ALOOPER_EVENT_INPUT, onWake, engine);
  int wakeFd = engine->pipe[1];
  auto *woken = &engine->woken;
  // From any thread: one byte wakes the main thread, however many settle before it runs.
  engine->bridge = std::make_unique<sveltynx::Bridge>([wakeFd, woken] {
    if (!woken->exchange(true)) {
      char byte = 1;
      (void)write(wakeFd, &byte, 1);
    }
  });
  return reinterpret_cast<jlong>(engine);
}

JNIEXPORT jbyteArray JNICALL
Java_dev_sveltynx_audioapi_Engine_run(JNIEnv *env, jobject, jlong handle, jbyteArray json, jbyteArray bytes) {
  auto *engine = reinterpret_cast<Engine *>(handle);
  auto text = fromJava(env, json);
  auto data = fromJava(env, bytes);
  auto answer = engine->bridge->run(std::string(text.begin(), text.end()), data.data(), data.size());
  engine->lastBytes = std::move(answer.bytes);
  return toJava(env, answer.json);
}

JNIEXPORT jbyteArray JNICALL Java_dev_sveltynx_audioapi_Engine_lastBytes(JNIEnv *env, jobject, jlong handle) {
  auto *engine = reinterpret_cast<Engine *>(handle);
  return toJava(env, std::exchange(engine->lastBytes, {}));
}

JNIEXPORT void JNICALL Java_dev_sveltynx_audioapi_Engine_destroy(JNIEnv *env, jobject, jlong handle) {
  auto *engine = reinterpret_cast<Engine *>(handle);
  ALooper_removeFd(engine->looper, engine->pipe[0]);
  ALooper_release(engine->looper);
  // The bridge stops its contexts and threads before the pipe closes, so nothing writes to it after.
  engine->bridge.reset();
  close(engine->pipe[0]);
  close(engine->pipe[1]);
  env->DeleteGlobalRef(engine->owner);
  delete engine;
}

} // extern "C"
