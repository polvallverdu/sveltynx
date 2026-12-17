#pragma once

// The engine calls fbjni once, to give a thread the app's class loader. Sveltynx's engine never looks
// up a Java class from such a thread, so this stands in for it.
namespace facebook::jni {

struct ThreadScope {
  template <typename Body>
  static void WithClassLoader(Body &&body) {
    body();
  }
};

} // namespace facebook::jni
