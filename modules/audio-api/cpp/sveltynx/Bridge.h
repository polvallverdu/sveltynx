#pragma once

#include "Runtime.h"

#include <audioapi/events/IAudioEventHandlerRegistry.h>
#include <audioapi/jsi/JsCallInvoker.h>

#include <cstdint>
#include <functional>
#include <memory>
#include <mutex>
#include <string>
#include <unordered_map>
#include <vector>

namespace sveltynx {

/// What crosses to JavaScript: JSON, and the bytes that its `{"$b": [offset, length]}` values point into.
struct Message {
  std::string json;
  std::vector<uint8_t> bytes;
};

/// Runs the page's Web Audio calls on the engine's glue, through the runtime without JavaScript.
///
/// `run` takes a list of operations, as JSON, and answers with the value of the last:
///
/// - `["g", into, name, ...args]` calls a global function, such as `__createAudioContext`
/// - `["c", into, object, name, ...args]` calls a method
/// - `["r", into, object, name]` reads a property
/// - `["w", object, name, value]` writes a property
/// - `["f", object]` lets go of an object
///
/// `into` is the number under which JavaScript names an object that comes back, or 0. Arguments are
/// JSON, and `{"$o": n}` is an object, `{"$u": 0}` undefined, `{"$fn": n}` a function of the page,
/// `{"$f": [offset, length]}` a Float32Array and `{"$b": [offset, length]}` an ArrayBuffer in the
/// bytes. An object that comes back without a number gets a negative one. A failed operation answers
/// `{"$e": message, "name": ...}`, and the ones after it are not run.
///
/// Promises and the engine's events settle later, on another thread. The bridge asks `wake` for a
/// call of `drain` on its own thread, which answers with `["p", promise, fulfilled, value]` and
/// `["fn", function, ...args]` items.
class Bridge {
 public:
  explicit Bridge(std::function<void()> wake);
  ~Bridge();

  Message run(const std::string &json, const uint8_t *bytes, size_t size);
  Message drain();

 private:
  class Invoker;

  Runtime runtime_;
  std::shared_ptr<Invoker> invoker_;
  std::shared_ptr<audioapi::IAudioEventHandlerRegistry> registry_;
  std::unordered_map<int64_t, std::shared_ptr<ObjectData>> objects_;
  /// The number of an object that went to JavaScript, by what it wraps, so it keeps its number.
  std::unordered_map<const void *, int64_t> numbers_;
  int64_t nextNumber_ = -1;
  uint64_t nextPromise_ = 1;
  std::vector<std::string> events_;
  std::vector<uint8_t> eventBytes_;
  /// The arrays the current operation was given, for one that fills them ("a").
  std::vector<std::shared_ptr<ObjectData>> given_;

  jsi::Value decode(const struct Json &json, const uint8_t *bytes, size_t size);
  std::string encode(const jsi::Value &value, std::vector<uint8_t> &bytes, int64_t into);
  std::string encodeSlot(const Slot &slot, std::vector<uint8_t> &bytes, int64_t into, int depth);
  jsi::Value runOne(const struct Json &op, const uint8_t *bytes, size_t size, int64_t &into);
  std::shared_ptr<ObjectData> object(int64_t number);
};

} // namespace sveltynx
