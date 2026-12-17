#pragma once

#include <string>

namespace audioapi {

/// The app's folders. Sveltynx sets them from Kotlin when the engine loads, without fbjni.
class NativeFileInfo {
 public:
  static void warmCache() {}
  static void setDirs(std::string files, std::string cache);
  static std::string getFilesDir();
  static std::string getCacheDir();
};

} // namespace audioapi
