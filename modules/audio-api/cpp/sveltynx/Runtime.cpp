#include "Runtime.h"

#include <sstream>
#include <stdexcept>
#include <utility>

namespace sveltynx {

namespace {

[[noreturn]] void unsupported(const char *what) {
  throw jsi::JSINativeException(std::string("Sveltynx's audio runtime has no ") + what);
}

} // namespace

struct Runtime::StringValue final : PointerValue {
  explicit StringValue(std::string value) : text(std::move(value)) {}
  void invalidate() noexcept override {
    delete this;
  }
  std::string text;
};

struct Runtime::ObjectValue final : PointerValue {
  explicit ObjectValue(std::shared_ptr<ObjectData> value) : data(std::move(value)) {}
  void invalidate() noexcept override {
    delete this;
  }
  std::shared_ptr<ObjectData> data;
};

const std::string &Runtime::textOf(const PointerValue *pv) {
  return static_cast<const StringValue *>(pv)->text;
}

const std::shared_ptr<ObjectData> &Runtime::objectOf(const PointerValue *pv) {
  return static_cast<const ObjectValue *>(pv)->data;
}

std::shared_ptr<ObjectData> Runtime::dataOf(const jsi::Object &object) {
  return objectOf(getPointerValue(object));
}

Runtime::Runtime() : global_(std::make_shared<ObjectData>()) {
  // What the glue takes from `globalThis`: `Promise`, and `Object.defineProperty`.
  auto promise = hostFunction([](jsi::Runtime &, const jsi::Value &, const jsi::Value *, size_t) -> jsi::Value {
    unsupported("Promise without new");
  });
  promise->construct = [this](jsi::Runtime &, const jsi::Value *args, size_t count) {
    return jsi::Value(*this, toObject(makePromise(args, count)));
  };
  global_->properties["Promise"] = Slot::ofObject(promise);

  auto object = std::make_shared<ObjectData>();
  object->properties["defineProperty"] = Slot::ofObject(hostFunction(
      [this](jsi::Runtime &, const jsi::Value &, const jsi::Value *args, size_t count) -> jsi::Value {
        if (count < 3 || !args[0].isObject() || !args[2].isObject()) {
          unsupported("defineProperty of this kind");
        }
        auto target = dataOf(args[0].getObject(*this));
        auto descriptor = dataOf(args[2].getObject(*this));
        target->properties[toSlot(args[1]).text] = descriptor->properties["value"];
        return jsi::Value(*this, args[0]);
      }));
  global_->properties["Object"] = Slot::ofObject(object);

  // `String(value)`, which jsi's Value::toString calls: the glue reads an enum's name with it.
  global_->properties["String"] = Slot::ofObject(hostFunction(
      [this](jsi::Runtime &, const jsi::Value &, const jsi::Value *args, size_t count) -> jsi::Value {
        auto slot = count > 0 ? toSlot(args[0]) : Slot::ofString("");
        std::string text;
        switch (slot.type) {
          case Slot::Type::Undefined:
            text = "undefined";
            break;
          case Slot::Type::Null:
            text = "null";
            break;
          case Slot::Type::Bool:
            text = slot.boolean ? "true" : "false";
            break;
          case Slot::Type::Number: {
            std::ostringstream out;
            out.precision(17);
            out << slot.number;
            text = out.str();
            break;
          }
          case Slot::Type::String:
            text = slot.text;
            break;
          case Slot::Type::Object:
            text = "[object Object]";
            break;
        }
        return toValue(Slot::ofString(text));
      }));

  // `new Float32Array(arrayBuffer)` gives a plain view, marked so the page makes a real one of it.
  float32Array_ = hostFunction([](jsi::Runtime &, const jsi::Value &, const jsi::Value *, size_t) -> jsi::Value {
    unsupported("Float32Array without new");
  });
  float32Array_->construct = [this](jsi::Runtime &, const jsi::Value *args, size_t count) {
    if (count < 1 || !args[0].isObject() || dataOf(args[0].getObject(*this))->kind != ObjectData::Kind::ArrayBuffer) {
      unsupported("Float32Array but of an ArrayBuffer");
    }
    auto buffer = dataOf(args[0].getObject(*this));
    return jsi::Value(*this, toObject(float32View(buffer, buffer->buffer->size() / sizeof(float))));
  };
  global_->properties["Float32Array"] = Slot::ofObject(float32Array_);
}

std::shared_ptr<ObjectData> Runtime::float32View(const std::shared_ptr<ObjectData> &buffer, size_t length) {
  auto view = std::make_shared<ObjectData>();
  view->properties["buffer"] = Slot::ofObject(buffer);
  view->properties["byteOffset"] = Slot::ofNumber(0);
  view->properties["byteLength"] = Slot::ofNumber(static_cast<double>(length * sizeof(float)));
  view->properties["length"] = Slot::ofNumber(static_cast<double>(length));
  view->properties["BYTES_PER_ELEMENT"] = Slot::ofNumber(4);
  view->properties["$f32"] = Slot::ofBool(true);
  return view;
}

Runtime::~Runtime() = default;

std::shared_ptr<ObjectData> Runtime::hostFunction(jsi::HostFunctionType function) {
  auto data = std::make_shared<ObjectData>();
  data->kind = ObjectData::Kind::Function;
  data->function = std::move(function);
  return data;
}

std::shared_ptr<ObjectData> Runtime::makePromise(const jsi::Value *args, size_t count) {
  if (count < 1 || !args[0].isObject()) {
    unsupported("Promise without an executor");
  }
  auto promise = std::make_shared<ObjectData>();
  promise->promise = onPromise ? onPromise() : 0;
  auto settle = [this, id = promise->promise](bool fulfilled) {
    return toObject(hostFunction(
        [this, id, fulfilled](jsi::Runtime &, const jsi::Value &, const jsi::Value *args, size_t count) {
          if (onSettle) {
            if (count > 0) {
              onSettle(id, fulfilled, args[0]);
            } else {
              onSettle(id, fulfilled, jsi::Value::undefined());
            }
          }
          return jsi::Value::undefined();
        }));
  };
  jsi::Value both[] = {jsi::Value(*this, settle(true)), jsi::Value(*this, settle(false))};
  auto executor = args[0].getObject(*this).getFunction(*this);
  call(executor, jsi::Value::undefined(), both, 2);
  return promise;
}

jsi::Object Runtime::toObject(const std::shared_ptr<ObjectData> &data) {
  return make<jsi::Object>(new ObjectValue(data));
}

jsi::Value Runtime::toValue(const Slot &slot) {
  switch (slot.type) {
    case Slot::Type::Undefined:
      return jsi::Value::undefined();
    case Slot::Type::Null:
      return jsi::Value::null();
    case Slot::Type::Bool:
      return {slot.boolean};
    case Slot::Type::Number:
      return {slot.number};
    case Slot::Type::String:
      return make<jsi::String>(new StringValue(slot.text));
    case Slot::Type::Object:
      return toObject(slot.object);
  }
  return jsi::Value::undefined();
}

Slot Runtime::toSlot(const jsi::Value &value) {
  Slot slot;
  if (value.isNull()) {
    slot.type = Slot::Type::Null;
  } else if (value.isBool()) {
    slot.type = Slot::Type::Bool;
    slot.boolean = value.getBool();
  } else if (value.isNumber()) {
    slot = Slot::ofNumber(value.getNumber());
  } else if (value.isString()) {
    slot = Slot::ofString(textOf(getPointerValue(value)));
  } else if (value.isObject()) {
    slot = Slot::ofObject(objectOf(getPointerValue(value)));
  } else if (!value.isUndefined()) {
    unsupported("symbols or bigints");
  }
  return slot;
}

jsi::Value Runtime::evaluateJavaScript(const std::shared_ptr<const jsi::Buffer> &, const std::string &) {
  unsupported("JavaScript");
}
std::shared_ptr<const jsi::PreparedJavaScript> Runtime::prepareJavaScript(const std::shared_ptr<const jsi::Buffer> &, std::string) {
  unsupported("JavaScript");
}
jsi::Value Runtime::evaluatePreparedJavaScript(const std::shared_ptr<const jsi::PreparedJavaScript> &) {
  unsupported("JavaScript");
}
void Runtime::queueMicrotask(const jsi::Function &) {
  unsupported("microtasks");
}
bool Runtime::drainMicrotasks(int) {
  return true;
}
jsi::Object Runtime::global() {
  return toObject(global_);
}
std::string Runtime::description() {
  return "Sveltynx audio runtime";
}
bool Runtime::isInspectable() {
  return false;
}

Runtime::PointerValue *Runtime::cloneSymbol(const PointerValue *) {
  unsupported("symbols");
}
Runtime::PointerValue *Runtime::cloneBigInt(const PointerValue *) {
  unsupported("bigints");
}
Runtime::PointerValue *Runtime::cloneString(const PointerValue *pv) {
  return new StringValue(textOf(pv));
}
Runtime::PointerValue *Runtime::cloneObject(const PointerValue *pv) {
  return new ObjectValue(objectOf(pv));
}
Runtime::PointerValue *Runtime::clonePropNameID(const PointerValue *pv) {
  return new StringValue(textOf(pv));
}

jsi::PropNameID Runtime::createPropNameIDFromAscii(const char *str, size_t length) {
  return make<jsi::PropNameID>(new StringValue(std::string(str, length)));
}
jsi::PropNameID Runtime::createPropNameIDFromUtf8(const uint8_t *utf8, size_t length) {
  return make<jsi::PropNameID>(new StringValue(std::string(reinterpret_cast<const char *>(utf8), length)));
}
jsi::PropNameID Runtime::createPropNameIDFromString(const jsi::String &str) {
  return make<jsi::PropNameID>(new StringValue(textOf(getPointerValue(str))));
}
jsi::PropNameID Runtime::createPropNameIDFromSymbol(const jsi::Symbol &) {
  unsupported("symbols");
}
std::string Runtime::utf8(const jsi::PropNameID &name) {
  return textOf(getPointerValue(name));
}
bool Runtime::compare(const jsi::PropNameID &a, const jsi::PropNameID &b) {
  return utf8(a) == utf8(b);
}

std::string Runtime::symbolToString(const jsi::Symbol &) {
  unsupported("symbols");
}

jsi::BigInt Runtime::createBigIntFromInt64(int64_t) {
  unsupported("bigints");
}
jsi::BigInt Runtime::createBigIntFromUint64(uint64_t) {
  unsupported("bigints");
}
bool Runtime::bigintIsInt64(const jsi::BigInt &) {
  unsupported("bigints");
}
bool Runtime::bigintIsUint64(const jsi::BigInt &) {
  unsupported("bigints");
}
uint64_t Runtime::truncate(const jsi::BigInt &) {
  unsupported("bigints");
}
jsi::String Runtime::bigintToString(const jsi::BigInt &, int) {
  unsupported("bigints");
}

jsi::String Runtime::createStringFromAscii(const char *str, size_t length) {
  return make<jsi::String>(new StringValue(std::string(str, length)));
}
jsi::String Runtime::createStringFromUtf8(const uint8_t *utf8, size_t length) {
  return make<jsi::String>(new StringValue(std::string(reinterpret_cast<const char *>(utf8), length)));
}
std::string Runtime::utf8(const jsi::String &str) {
  return textOf(getPointerValue(str));
}

jsi::Object Runtime::createObject() {
  return toObject(std::make_shared<ObjectData>());
}
jsi::Object Runtime::createObject(std::shared_ptr<jsi::HostObject> ho) {
  auto data = std::make_shared<ObjectData>();
  data->kind = ObjectData::Kind::Host;
  data->host = std::move(ho);
  return toObject(data);
}
std::shared_ptr<jsi::HostObject> Runtime::getHostObject(const jsi::Object &object) {
  return dataOf(object)->host;
}
jsi::HostFunctionType &Runtime::getHostFunction(const jsi::Function &function) {
  return dataOf(function)->function;
}

bool Runtime::hasNativeState(const jsi::Object &object) {
  return dataOf(object)->state != nullptr;
}
std::shared_ptr<jsi::NativeState> Runtime::getNativeState(const jsi::Object &object) {
  return dataOf(object)->state;
}
void Runtime::setNativeState(const jsi::Object &object, std::shared_ptr<jsi::NativeState> state) {
  dataOf(object)->state = std::move(state);
}

jsi::Value Runtime::getProperty(const jsi::Object &object, const jsi::PropNameID &name) {
  auto data = dataOf(object);
  if (data->kind == ObjectData::Kind::Host) {
    return data->host->get(*this, name);
  }
  auto key = utf8(name);
  if (data->kind == ObjectData::Kind::Array && key == "length") {
    return {static_cast<double>(data->items.size())};
  }
  auto found = data->properties.find(key);
  return found == data->properties.end() ? jsi::Value::undefined() : toValue(found->second);
}
jsi::Value Runtime::getProperty(const jsi::Object &object, const jsi::String &name) {
  return getProperty(object, createPropNameIDFromString(name));
}
bool Runtime::hasProperty(const jsi::Object &object, const jsi::PropNameID &name) {
  auto data = dataOf(object);
  if (data->kind == ObjectData::Kind::Host) {
    return !data->host->get(*this, name).isUndefined();
  }
  return data->properties.contains(utf8(name));
}
bool Runtime::hasProperty(const jsi::Object &object, const jsi::String &name) {
  return hasProperty(object, createPropNameIDFromString(name));
}
void Runtime::setPropertyValue(const jsi::Object &object, const jsi::PropNameID &name, const jsi::Value &value) {
  auto data = dataOf(object);
  if (data->kind == ObjectData::Kind::Host) {
    data->host->set(*this, name, value);
    return;
  }
  data->properties[utf8(name)] = toSlot(value);
}
void Runtime::setPropertyValue(const jsi::Object &object, const jsi::String &name, const jsi::Value &value) {
  setPropertyValue(object, createPropNameIDFromString(name), value);
}

bool Runtime::isArray(const jsi::Object &object) const {
  return dataOf(object)->kind == ObjectData::Kind::Array;
}
bool Runtime::isArrayBuffer(const jsi::Object &object) const {
  return dataOf(object)->kind == ObjectData::Kind::ArrayBuffer;
}
bool Runtime::isFunction(const jsi::Object &object) const {
  return dataOf(object)->kind == ObjectData::Kind::Function;
}
bool Runtime::isHostObject(const jsi::Object &object) const {
  return dataOf(object)->kind == ObjectData::Kind::Host;
}
bool Runtime::isHostFunction(const jsi::Function &function) const {
  return dataOf(function)->function != nullptr;
}
jsi::Array Runtime::getPropertyNames(const jsi::Object &object) {
  auto data = dataOf(object);
  std::vector<std::string> names;
  if (data->kind == ObjectData::Kind::Host) {
    for (auto &name : data->host->getPropertyNames(*this)) {
      names.push_back(utf8(name));
    }
  } else {
    for (auto &[name, _] : data->properties) {
      names.push_back(name);
    }
  }
  auto array = createArray(names.size());
  for (size_t i = 0; i < names.size(); i++) {
    dataOf(array)->items[i] = Slot::ofString(names[i]);
  }
  return array;
}

// Nothing is collected while the runtime lives, so a weak object is a strong one.
jsi::WeakObject Runtime::createWeakObject(const jsi::Object &object) {
  return make<jsi::WeakObject>(new ObjectValue(dataOf(object)));
}
jsi::Value Runtime::lockWeakObject(const jsi::WeakObject &weak) {
  return toObject(objectOf(getPointerValue(weak)));
}

jsi::Array Runtime::createArray(size_t length) {
  auto data = std::make_shared<ObjectData>();
  data->kind = ObjectData::Kind::Array;
  data->items.resize(length);
  return make<jsi::Object>(new ObjectValue(data)).getArray(*this);
}
jsi::ArrayBuffer Runtime::createArrayBuffer(std::shared_ptr<jsi::MutableBuffer> buffer) {
  auto data = std::make_shared<ObjectData>();
  data->kind = ObjectData::Kind::ArrayBuffer;
  data->buffer = std::move(buffer);
  return make<jsi::Object>(new ObjectValue(data)).getArrayBuffer(*this);
}
size_t Runtime::size(const jsi::Array &array) {
  return dataOf(array)->items.size();
}
size_t Runtime::size(const jsi::ArrayBuffer &buffer) {
  return dataOf(buffer)->buffer->size();
}
uint8_t *Runtime::data(const jsi::ArrayBuffer &buffer) {
  return dataOf(buffer)->buffer->data();
}
jsi::Value Runtime::getValueAtIndex(const jsi::Array &array, size_t i) {
  auto data = dataOf(array);
  return i < data->items.size() ? toValue(data->items[i]) : jsi::Value::undefined();
}
void Runtime::setValueAtIndexImpl(const jsi::Array &array, size_t i, const jsi::Value &value) {
  auto data = dataOf(array);
  if (i >= data->items.size()) {
    data->items.resize(i + 1);
  }
  data->items[i] = toSlot(value);
}

jsi::Function Runtime::createFunctionFromHostFunction(const jsi::PropNameID &, unsigned int, jsi::HostFunctionType func) {
  return toObject(hostFunction(std::move(func))).getFunction(*this);
}
jsi::Value Runtime::call(const jsi::Function &function, const jsi::Value &jsThis, const jsi::Value *args, size_t count) {
  auto data = dataOf(function);
  if (!data->function) {
    unsupported("functions of JavaScript");
  }
  return data->function(*this, jsThis, args, count);
}
jsi::Value Runtime::callAsConstructor(const jsi::Function &function, const jsi::Value *args, size_t count) {
  auto data = dataOf(function);
  if (!data->construct) {
    unsupported("constructors but Promise");
  }
  return data->construct(*this, args, count);
}

bool Runtime::strictEquals(const jsi::Symbol &, const jsi::Symbol &) const {
  unsupported("symbols");
}
bool Runtime::strictEquals(const jsi::BigInt &, const jsi::BigInt &) const {
  unsupported("bigints");
}
bool Runtime::strictEquals(const jsi::String &a, const jsi::String &b) const {
  return textOf(getPointerValue(a)) == textOf(getPointerValue(b));
}
bool Runtime::strictEquals(const jsi::Object &a, const jsi::Object &b) const {
  return dataOf(a) == dataOf(b);
}

bool Runtime::instanceOf(const jsi::Object &object, const jsi::Function &constructor) {
  // Only Float32Array is asked about, by the glue that reads a wave shaper's curve.
  return dataOf(constructor) == float32Array_ && dataOf(object)->properties.count("$f32") != 0;
}
void Runtime::setExternalMemoryPressure(const jsi::Object &, size_t) {}

jsi::Value Runtime::errorOf(const char *name, const jsi::String &msg) {
  auto error = std::make_shared<ObjectData>();
  error->properties["name"] = Slot::ofString(name);
  error->properties["message"] = Slot::ofString(utf8(msg));
  return toObject(error);
}
jsi::Value Runtime::createError(const jsi::String &msg) {
  return errorOf("Error", msg);
}
jsi::Value Runtime::createEvalError(const jsi::String &msg) {
  return errorOf("EvalError", msg);
}
jsi::Value Runtime::createRangeError(const jsi::String &msg) {
  return errorOf("RangeError", msg);
}
jsi::Value Runtime::createReferenceError(const jsi::String &msg) {
  return errorOf("ReferenceError", msg);
}
jsi::Value Runtime::createSyntaxError(const jsi::String &msg) {
  return errorOf("SyntaxError", msg);
}
jsi::Value Runtime::createTypeError(const jsi::String &msg) {
  return errorOf("TypeError", msg);
}
jsi::Value Runtime::createURIError(const jsi::String &msg) {
  return errorOf("URIError", msg);
}

} // namespace sveltynx
