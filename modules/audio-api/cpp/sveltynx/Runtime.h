#pragma once

#include <jsi/jsi.h>

#include <map>
#include <memory>
#include <string>
#include <vector>

namespace sveltynx {

namespace jsi = facebook::jsi;

struct ObjectData;

/// A value as the runtime keeps it, without a runtime: what an object's property or an array's item holds.
struct Slot {
  enum class Type { Undefined, Null, Bool, Number, String, Object } type = Type::Undefined;
  bool boolean = false;
  double number = 0;
  std::string text;
  std::shared_ptr<ObjectData> object;

  static Slot ofNumber(double value) {
    Slot slot;
    slot.type = Type::Number;
    slot.number = value;
    return slot;
  }
  static Slot ofBool(bool value) {
    Slot slot;
    slot.type = Type::Bool;
    slot.boolean = value;
    return slot;
  }
  static Slot ofString(std::string value) {
    Slot slot;
    slot.type = Type::String;
    slot.text = std::move(value);
    return slot;
  }
  static Slot ofObject(std::shared_ptr<ObjectData> value) {
    Slot slot;
    slot.type = Type::Object;
    slot.object = std::move(value);
    return slot;
  }
};

/// An object of the runtime. The engine's glue makes and reads such objects; JavaScript only sees
/// what the bridge turns them into.
struct ObjectData {
  enum class Kind { Plain, Array, Function, ArrayBuffer, Host } kind = Kind::Plain;
  std::map<std::string, Slot> properties;
  std::vector<Slot> items;
  jsi::HostFunctionType function;
  /// Makes the object when the function is called with `new`. Only the runtime's own `Promise` has one.
  std::function<jsi::Value(jsi::Runtime &, const jsi::Value *, size_t)> construct;
  std::shared_ptr<jsi::HostObject> host;
  std::shared_ptr<jsi::MutableBuffer> buffer;
  std::shared_ptr<jsi::NativeState> state;
  /// Set on a promise that the runtime's `Promise` made, so the bridge can name it to JavaScript.
  uint64_t promise = 0;
};

/// A JSI runtime without JavaScript. react-native-audio-api's glue (its HostObjects) is written for
/// JSI, so with this it runs unchanged: the bridge calls its functions with values made here, and
/// turns what they return into messages for the page's JavaScript. It is used on one thread only.
class Runtime : public jsi::Runtime {
 public:
  Runtime();
  ~Runtime() override;

  /// Called when the engine's glue makes a promise: the bridge tells JavaScript when it settles.
  std::function<uint64_t()> onPromise;
  std::function<void(uint64_t, bool, const jsi::Value &)> onSettle;

  jsi::Value toValue(const Slot &slot);
  Slot toSlot(const jsi::Value &value);
  jsi::Object toObject(const std::shared_ptr<ObjectData> &data);
  static std::shared_ptr<ObjectData> dataOf(const jsi::Object &object);
  /// What `new Float32Array(buffer)` makes here: a plain object with what the glue reads of a view.
  static std::shared_ptr<ObjectData> float32View(const std::shared_ptr<ObjectData> &buffer, size_t length);

  jsi::Value evaluateJavaScript(const std::shared_ptr<const jsi::Buffer> &buffer, const std::string &sourceURL) override;
  std::shared_ptr<const jsi::PreparedJavaScript> prepareJavaScript(const std::shared_ptr<const jsi::Buffer> &buffer, std::string sourceURL) override;
  jsi::Value evaluatePreparedJavaScript(const std::shared_ptr<const jsi::PreparedJavaScript> &js) override;
  void queueMicrotask(const jsi::Function &callback) override;
  bool drainMicrotasks(int maxMicrotasksHint = -1) override;
  jsi::Object global() override;
  std::string description() override;
  bool isInspectable() override;

 protected:
  PointerValue *cloneSymbol(const PointerValue *pv) override;
  PointerValue *cloneBigInt(const PointerValue *pv) override;
  PointerValue *cloneString(const PointerValue *pv) override;
  PointerValue *cloneObject(const PointerValue *pv) override;
  PointerValue *clonePropNameID(const PointerValue *pv) override;

  jsi::PropNameID createPropNameIDFromAscii(const char *str, size_t length) override;
  jsi::PropNameID createPropNameIDFromUtf8(const uint8_t *utf8, size_t length) override;
  jsi::PropNameID createPropNameIDFromString(const jsi::String &str) override;
  jsi::PropNameID createPropNameIDFromSymbol(const jsi::Symbol &sym) override;
  std::string utf8(const jsi::PropNameID &) override;
  bool compare(const jsi::PropNameID &, const jsi::PropNameID &) override;

  std::string symbolToString(const jsi::Symbol &) override;

  jsi::BigInt createBigIntFromInt64(int64_t) override;
  jsi::BigInt createBigIntFromUint64(uint64_t) override;
  bool bigintIsInt64(const jsi::BigInt &) override;
  bool bigintIsUint64(const jsi::BigInt &) override;
  uint64_t truncate(const jsi::BigInt &) override;
  jsi::String bigintToString(const jsi::BigInt &, int) override;

  jsi::String createStringFromAscii(const char *str, size_t length) override;
  jsi::String createStringFromUtf8(const uint8_t *utf8, size_t length) override;
  std::string utf8(const jsi::String &) override;

  jsi::Object createObject() override;
  jsi::Object createObject(std::shared_ptr<jsi::HostObject> ho) override;
  std::shared_ptr<jsi::HostObject> getHostObject(const jsi::Object &) override;
  jsi::HostFunctionType &getHostFunction(const jsi::Function &) override;

  bool hasNativeState(const jsi::Object &) override;
  std::shared_ptr<jsi::NativeState> getNativeState(const jsi::Object &) override;
  void setNativeState(const jsi::Object &, std::shared_ptr<jsi::NativeState> state) override;

  jsi::Value getProperty(const jsi::Object &, const jsi::PropNameID &name) override;
  jsi::Value getProperty(const jsi::Object &, const jsi::String &name) override;
  bool hasProperty(const jsi::Object &, const jsi::PropNameID &name) override;
  bool hasProperty(const jsi::Object &, const jsi::String &name) override;
  void setPropertyValue(const jsi::Object &, const jsi::PropNameID &name, const jsi::Value &value) override;
  void setPropertyValue(const jsi::Object &, const jsi::String &name, const jsi::Value &value) override;

  bool isArray(const jsi::Object &) const override;
  bool isArrayBuffer(const jsi::Object &) const override;
  bool isFunction(const jsi::Object &) const override;
  bool isHostObject(const jsi::Object &) const override;
  bool isHostFunction(const jsi::Function &) const override;
  jsi::Array getPropertyNames(const jsi::Object &) override;

  jsi::WeakObject createWeakObject(const jsi::Object &) override;
  jsi::Value lockWeakObject(const jsi::WeakObject &) override;

  jsi::Array createArray(size_t length) override;
  jsi::ArrayBuffer createArrayBuffer(std::shared_ptr<jsi::MutableBuffer> buffer) override;
  size_t size(const jsi::Array &) override;
  size_t size(const jsi::ArrayBuffer &) override;
  uint8_t *data(const jsi::ArrayBuffer &) override;
  jsi::Value getValueAtIndex(const jsi::Array &, size_t i) override;
  void setValueAtIndexImpl(const jsi::Array &, size_t i, const jsi::Value &value) override;

  jsi::Function createFunctionFromHostFunction(const jsi::PropNameID &name, unsigned int paramCount, jsi::HostFunctionType func) override;
  jsi::Value call(const jsi::Function &, const jsi::Value &jsThis, const jsi::Value *args, size_t count) override;
  jsi::Value callAsConstructor(const jsi::Function &, const jsi::Value *args, size_t count) override;

  bool strictEquals(const jsi::Symbol &a, const jsi::Symbol &b) const override;
  bool strictEquals(const jsi::BigInt &a, const jsi::BigInt &b) const override;
  bool strictEquals(const jsi::String &a, const jsi::String &b) const override;
  bool strictEquals(const jsi::Object &a, const jsi::Object &b) const override;

  bool instanceOf(const jsi::Object &o, const jsi::Function &f) override;
  void setExternalMemoryPressure(const jsi::Object &obj, size_t amount) override;

  jsi::Value createError(const jsi::String &msg) override;
  jsi::Value createEvalError(const jsi::String &msg) override;
  jsi::Value createRangeError(const jsi::String &msg) override;
  jsi::Value createReferenceError(const jsi::String &msg) override;
  jsi::Value createSyntaxError(const jsi::String &msg) override;
  jsi::Value createTypeError(const jsi::String &msg) override;
  jsi::Value createURIError(const jsi::String &msg) override;

 private:
  struct StringValue;
  struct ObjectValue;
  std::shared_ptr<ObjectData> global_;
  std::shared_ptr<ObjectData> float32Array_;

  static const std::string &textOf(const PointerValue *pv);
  static const std::shared_ptr<ObjectData> &objectOf(const PointerValue *pv);

  jsi::Value errorOf(const char *name, const jsi::String &msg);
  std::shared_ptr<ObjectData> hostFunction(jsi::HostFunctionType function);
  std::shared_ptr<ObjectData> makePromise(const jsi::Value *args, size_t count);
};

} // namespace sveltynx
