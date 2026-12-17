#include <audioapi/android/system/NativeFileInfo.hpp>

#include <mutex>
#include <utility>

namespace audioapi {

namespace {
std::mutex mutex;
std::string filesDir;
std::string cacheDir;
} // namespace

void NativeFileInfo::setDirs(std::string files, std::string cache) {
  std::lock_guard lock(mutex);
  filesDir = std::move(files);
  cacheDir = std::move(cache);
}

std::string NativeFileInfo::getFilesDir() {
  std::lock_guard lock(mutex);
  return filesDir;
}

std::string NativeFileInfo::getCacheDir() {
  std::lock_guard lock(mutex);
  return cacheDir;
}

} // namespace audioapi
