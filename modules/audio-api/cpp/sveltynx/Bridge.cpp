#include "Bridge.h"
#include "nodes/DynamicsCompressorNodeHostObject.h"
#include "nodes/ProcessorNode.h"

#include <audioapi/AudioAPIModuleInstaller.h>
#include <audioapi/events/AudioEventHandlerRegistry.h>

#include <cmath>
#include <cstdio>
#include <cstring>
#include <stdexcept>
#include <utility>

namespace sveltynx {

/// JSON as it was read.
struct Json {
  enum class Type { Null, Bool, Number, String, Array, Object } type = Type::Null;
  bool boolean = false;
  double number = 0;
  std::string text;
  std::vector<Json> items;
  std::vector<std::pair<std::string, Json>> fields;

  [[nodiscard]] const Json *field(const char *name) const {
    for (const auto &[key, value] : fields) {
      if (key == name) {
        return &value;
      }
    }
    return nullptr;
  }
};

namespace {

class Reader {
 public:
  explicit Reader(const std::string &text) : text_(text) {}

  Json read() {
    auto value = next();
    space();
    if (at_ != text_.size()) {
      fail("text after the value");
    }
    return value;
  }

 private:
  const std::string &text_;
  size_t at_ = 0;

  [[noreturn]] void fail(const char *what) const {
    throw std::runtime_error(std::string("Bad message from the page: ") + what);
  }

  void space() {
    while (at_ < text_.size() && std::isspace(static_cast<unsigned char>(text_[at_]))) {
      at_++;
    }
  }

  bool take(const char *word) {
    auto length = std::strlen(word);
    if (text_.compare(at_, length, word) == 0) {
      at_ += length;
      return true;
    }
    return false;
  }

  Json next() {
    space();
    if (at_ >= text_.size()) {
      fail("its end too early");
    }
    Json value;
    char c = text_[at_];
    if (c == '{') {
      at_++;
      value.type = Json::Type::Object;
      space();
      if (text_[at_] == '}') {
        at_++;
        return value;
      }
      while (true) {
        space();
        auto key = string();
        space();
        if (text_[at_++] != ':') {
          fail("no colon");
        }
        value.fields.emplace_back(std::move(key), next());
        space();
        c = text_[at_++];
        if (c == '}') {
          return value;
        }
        if (c != ',') {
          fail("no comma");
        }
      }
    }
    if (c == '[') {
      at_++;
      value.type = Json::Type::Array;
      space();
      if (text_[at_] == ']') {
        at_++;
        return value;
      }
      while (true) {
        value.items.push_back(next());
        space();
        c = text_[at_++];
        if (c == ']') {
          return value;
        }
        if (c != ',') {
          fail("no comma");
        }
      }
    }
    if (c == '"') {
      value.type = Json::Type::String;
      value.text = string();
      return value;
    }
    if (take("true") || take("false")) {
      value.type = Json::Type::Bool;
      value.boolean = text_[at_ - 1] == 'e' && text_[at_ - 2] == 'u';
      return value;
    }
    if (take("null")) {
      return value;
    }
    char *end = nullptr;
    value.type = Json::Type::Number;
    value.number = std::strtod(text_.c_str() + at_, &end);
    if (end == text_.c_str() + at_) {
      fail("an unknown value");
    }
    at_ = end - text_.c_str();
    return value;
  }

  std::string string() {
    if (text_[at_++] != '"') {
      fail("no quote");
    }
    std::string out;
    while (at_ < text_.size()) {
      char c = text_[at_++];
      if (c == '"') {
        return out;
      }
      if (c != '\\') {
        out += c;
        continue;
      }
      c = text_[at_++];
      switch (c) {
        case 'n':
          out += '\n';
          break;
        case 't':
          out += '\t';
          break;
        case 'r':
          out += '\r';
          break;
        case 'b':
          out += '\b';
          break;
        case 'f':
          out += '\f';
          break;
        case 'u': {
          uint32_t code = hex();
          if (code >= 0xd800 && code < 0xdc00 && take("\\u")) {
            code = 0x10000 + ((code - 0xd800) << 10) + (hex() - 0xdc00);
          }
          utf8(out, code);
          break;
        }
        default:
          out += c;
      }
    }
    fail("an unended string");
  }

  uint32_t hex() {
    auto code = static_cast<uint32_t>(std::stoul(text_.substr(at_, 4), nullptr, 16));
    at_ += 4;
    return code;
  }

  static void utf8(std::string &out, uint32_t code) {
    if (code < 0x80) {
      out += static_cast<char>(code);
    } else if (code < 0x800) {
      out += static_cast<char>(0xc0 | (code >> 6));
      out += static_cast<char>(0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      out += static_cast<char>(0xe0 | (code >> 12));
      out += static_cast<char>(0x80 | ((code >> 6) & 0x3f));
      out += static_cast<char>(0x80 | (code & 0x3f));
    } else {
      out += static_cast<char>(0xf0 | (code >> 18));
      out += static_cast<char>(0x80 | ((code >> 12) & 0x3f));
      out += static_cast<char>(0x80 | ((code >> 6) & 0x3f));
      out += static_cast<char>(0x80 | (code & 0x3f));
    }
  }
};

std::string quote(const std::string &text) {
  std::string out = "\"";
  for (unsigned char c : text) {
    switch (c) {
      case '"':
        out += "\\\"";
        break;
      case '\\':
        out += "\\\\";
        break;
      case '\n':
        out += "\\n";
        break;
      default:
        if (c < 0x20) {
          char escaped[8];
          std::snprintf(escaped, sizeof(escaped), "\\u%04x", c);
          out += escaped;
        } else {
          out += static_cast<char>(c);
        }
    }
  }
  return out + "\"";
}

std::string number(double value) {
  if (!std::isfinite(value)) {
    // JSON has no such numbers, so they go as text that the page turns back.
    return std::isnan(value) ? "{\"$n\":\"NaN\"}" : (value > 0 ? "{\"$n\":\"Infinity\"}" : "{\"$n\":\"-Infinity\"}");
  }
  char text[32];
  std::snprintf(text, sizeof(text), "%.17g", value);
  return text;
}

class Bytes final : public jsi::MutableBuffer {
 public:
  Bytes(const uint8_t *data, size_t size) : bytes_(data, data + size) {}
  [[nodiscard]] size_t size() const override {
    return bytes_.size();
  }
  uint8_t *data() override {
    return bytes_.data();
  }

 private:
  std::vector<uint8_t> bytes_;
};

double numberOf(const Json &json) {
  if (json.type != Json::Type::Number) {
    throw std::runtime_error("Bad message from the page: a number was wanted");
  }
  return json.number;
}

const std::string &textOf(const Json &json) {
  if (json.type != Json::Type::String) {
    throw std::runtime_error("Bad message from the page: a name was wanted");
  }
  return json.text;
}

} // namespace

class Bridge::Invoker final : public audioapi::JsCallInvoker {
 public:
  explicit Invoker(std::function<void()> wake) : wake_(std::move(wake)) {}

  void invokeAsync(audioapi::JsCall &&call) noexcept override {
    {
      std::scoped_lock lock(mutex_);
      if (closed_) {
        return;
      }
      jobs_.push_back(std::move(call));
    }
    wake_();
  }

  /** For what settles while the page's operations run: the page hears of it once they are done. */
  void wake() {
    wake_();
  }

  std::vector<audioapi::JsCall> take() {
    std::scoped_lock lock(mutex_);
    return std::exchange(jobs_, {});
  }

  void close() {
    std::scoped_lock lock(mutex_);
    closed_ = true;
    jobs_.clear();
  }

 private:
  std::function<void()> wake_;
  std::mutex mutex_;
  std::vector<audioapi::JsCall> jobs_;
  bool closed_ = false;
};

Bridge::Bridge(std::function<void()> wake) : invoker_(std::make_shared<Invoker>(std::move(wake))) {
  runtime_.onPromise = [this] { return nextPromise_++; };
  runtime_.onSettle = [this](uint64_t promise, bool fulfilled, const jsi::Value &value) {
    invoker_->wake();
    events_.push_back(
        "[\"p\"," + std::to_string(promise) + (fulfilled ? ",true," : ",false,") + encode(value, eventBytes_, 0) + "]");
  };
  registry_ = std::make_shared<audioapi::AudioEventHandlerRegistry>(
      std::static_pointer_cast<audioapi::JsCallInvoker>(invoker_));
  std::shared_ptr<audioapi::JsCallInvoker> invoker = invoker_;
  audioapi::AudioAPIModuleInstaller::injectJSIBindings(&runtime_, invoker, registry_);
  // What Sveltynx adds to the engine: the nodes it lacks.
  runtime_.global().setProperty(
      runtime_,
      "__createDynamicsCompressor",
      jsi::Function::createFromHostFunction(
          runtime_,
          jsi::PropNameID::forAscii(runtime_, "__createDynamicsCompressor"),
          2,
          [](jsi::Runtime &runtime, const jsi::Value &, const jsi::Value *args, size_t count) {
            return DynamicsCompressorNodeHostObject::create(runtime, args, count);
          }));
  runtime_.global().setProperty(
      runtime_,
      "__createProcessorNode",
      jsi::Function::createFromHostFunction(
          runtime_,
          jsi::PropNameID::forAscii(runtime_, "__createProcessorNode"),
          4,
          [](jsi::Runtime &runtime, const jsi::Value &, const jsi::Value *args, size_t count) {
            return ProcessorNodeHostObject::create(runtime, args, count);
          }));
  // `this.value = audioParam.value` of upstream's AudioParam, without an answer to the page.
  runtime_.global().setProperty(
      runtime_,
      "__seedParam",
      jsi::Function::createFromHostFunction(
          runtime_,
          jsi::PropNameID::forAscii(runtime_, "__seedParam"),
          2,
          [](jsi::Runtime &runtime, const jsi::Value &, const jsi::Value *args, size_t count) {
            if (count < 2 || !args[0].isObject() || !args[1].isObject()) {
              throw jsi::JSError(runtime, "__seedParam takes a param and its context");
            }
            auto param = args[0].getObject(runtime);
            auto value = param.getProperty(runtime, "value");
            param.setProperty(runtime, "value", value);
            auto time = args[1].getObject(runtime).getProperty(runtime, "currentTime");
            param.getPropertyAsFunction(runtime, "setValueAtTime").callWithThis(runtime, param, value, time);
            return jsi::Value::undefined();
          }));
  // Object 0 is the global object, which has __createAudioContext and __AudioEventEmitter.
  objects_[0] = Runtime::dataOf(runtime_.global());
}

Bridge::~Bridge() {
  invoker_->close();
  objects_.clear();
  numbers_.clear();
}

std::shared_ptr<ObjectData> Bridge::object(int64_t number) {
  auto found = objects_.find(number);
  if (found == objects_.end()) {
    throw std::runtime_error("This audio object was let go of");
  }
  return found->second;
}

jsi::Value Bridge::decode(const Json &json, const uint8_t *bytes, size_t size) {
  switch (json.type) {
    case Json::Type::Null:
      return jsi::Value::null();
    case Json::Type::Bool:
      return {json.boolean};
    case Json::Type::Number:
      return {json.number};
    case Json::Type::String:
      return jsi::String::createFromUtf8(runtime_, json.text);
    case Json::Type::Array: {
      auto array = jsi::Array(runtime_, json.items.size());
      for (size_t i = 0; i < json.items.size(); i++) {
        array.setValueAtIndex(runtime_, i, decode(json.items[i], bytes, size));
      }
      return array;
    }
    case Json::Type::Object:
      break;
  }
  if (const auto *number = json.field("$o")) {
    return runtime_.toObject(object(static_cast<int64_t>(numberOf(*number))));
  }
  if (json.field("$u") != nullptr) {
    return jsi::Value::undefined();
  }
  if (const auto *special = json.field("$n")) {
    const auto &text = textOf(*special);
    return {text == "NaN" ? NAN : (text == "Infinity" ? INFINITY : -INFINITY)};
  }
  if (const auto *function = json.field("$fn")) {
    auto id = static_cast<int64_t>(numberOf(*function));
    return jsi::Function::createFromHostFunction(
        runtime_,
        jsi::PropNameID::forAscii(runtime_, "pageFunction"),
        0,
        [this, id](jsi::Runtime &, const jsi::Value &, const jsi::Value *args, size_t count) {
          std::string event = "[\"fn\"," + std::to_string(id);
          for (size_t i = 0; i < count; i++) {
            event += "," + encode(args[i], eventBytes_, 0);
          }
          events_.push_back(event + "]");
          invoker_->wake();
          return jsi::Value::undefined();
        });
  }
  const auto *floats = json.field("$f");
  const auto *raw = json.field("$b");
  const auto *view = json.field("$v");
  if (floats != nullptr || raw != nullptr || view != nullptr) {
    const auto &range = (floats != nullptr ? floats : (raw != nullptr ? raw : view))->items;
    auto offset = static_cast<size_t>(numberOf(range.at(0)));
    auto length = static_cast<size_t>(numberOf(range.at(1)));
    auto byteLength = floats != nullptr ? length * sizeof(float) : length;
    if (offset + byteLength > size) {
      throw std::runtime_error("Bad message from the page: an array outside its bytes");
    }
    auto buffer = jsi::ArrayBuffer(runtime_, std::make_shared<Bytes>(bytes + offset, byteLength));
    given_.push_back(Runtime::dataOf(buffer));
    if (raw != nullptr) {
      return buffer;
    }
    if (view != nullptr) {
      // Another typed array, such as the Uint8Array of a file to decode: [offset, byteLength, bytes per item].
      auto each = static_cast<double>(numberOf(range.at(2)));
      jsi::Object array(runtime_);
      array.setProperty(runtime_, "buffer", buffer);
      array.setProperty(runtime_, "byteOffset", 0);
      array.setProperty(runtime_, "byteLength", static_cast<double>(byteLength));
      array.setProperty(runtime_, "length", static_cast<double>(byteLength) / each);
      array.setProperty(runtime_, "BYTES_PER_ELEMENT", each);
      return array;
    }
    return runtime_.toObject(Runtime::float32View(Runtime::dataOf(buffer), length));
  }
  jsi::Object plain(runtime_);
  for (const auto &[key, value] : json.fields) {
    plain.setProperty(runtime_, key.c_str(), decode(value, bytes, size));
  }
  return plain;
}

std::string Bridge::encode(const jsi::Value &value, std::vector<uint8_t> &bytes, int64_t into) {
  return encodeSlot(runtime_.toSlot(value), bytes, into, 0);
}

std::string Bridge::encodeSlot(const Slot &slot, std::vector<uint8_t> &bytes, int64_t into, int depth) {
  switch (slot.type) {
    case Slot::Type::Undefined:
      return "{\"$u\":0}";
    case Slot::Type::Null:
      return "null";
    case Slot::Type::Bool:
      return slot.boolean ? "true" : "false";
    case Slot::Type::Number:
      return number(slot.number);
    case Slot::Type::String:
      return quote(slot.text);
    case Slot::Type::Object:
      break;
  }
  const auto &data = slot.object;
  if (data->promise != 0) {
    return "{\"$p\":" + std::to_string(data->promise) + "}";
  }
  if (depth > 16) {
    throw std::runtime_error("An answer of the engine is nested too deeply");
  }
  switch (data->kind) {
    case ObjectData::Kind::ArrayBuffer: {
      // Each array starts at a multiple of 8, so the page can view it as floats or doubles.
      while (bytes.size() % 8 != 0) {
        bytes.push_back(0);
      }
      auto offset = bytes.size();
      bytes.insert(bytes.end(), data->buffer->data(), data->buffer->data() + data->buffer->size());
      return "{\"$b\":[" + std::to_string(offset) + "," + std::to_string(data->buffer->size()) + "]}";
    }
    case ObjectData::Kind::Array: {
      std::string out = "[";
      for (size_t i = 0; i < data->items.size(); i++) {
        out += (i == 0 ? "" : ",") + encodeSlot(data->items[i], bytes, 0, depth + 1);
      }
      return out + "]";
    }
    case ObjectData::Kind::Plain: {
      std::string out = "{";
      bool first = true;
      for (const auto &[key, value] : data->properties) {
        out += (first ? "" : ",") + quote(key) + ":" + encodeSlot(value, bytes, 0, depth + 1);
        first = false;
      }
      return out + "}";
    }
    case ObjectData::Kind::Host:
    case ObjectData::Kind::Function:
      break;
  }
  // A host object or function stays here, and the page gets its number.
  const void *key = data->kind == ObjectData::Kind::Host ? static_cast<const void *>(data->host.get())
                                                          : static_cast<const void *>(data.get());
  if (depth == 0 && into != 0) {
    objects_[into] = data;
    numbers_[key] = into;
    return "null";
  }
  auto found = numbers_.find(key);
  int64_t number = found != numbers_.end() ? found->second : nextNumber_--;
  objects_[number] = data;
  numbers_[key] = number;
  return "{\"$o\":" + std::to_string(number) + "}";
}

jsi::Value Bridge::runOne(const Json &op, const uint8_t *bytes, size_t size, int64_t &into) {
  if (op.type != Json::Type::Array || op.items.empty()) {
    throw std::runtime_error("Bad message from the page: an operation is a list");
  }
  const auto &kind = textOf(op.items[0]);
  auto arguments = [&](size_t from) {
    std::vector<jsi::Value> args;
    for (size_t i = from; i < op.items.size(); i++) {
      args.push_back(decode(op.items[i], bytes, size));
    }
    return args;
  };
  given_.clear();
  if (kind == "g" || kind == "c" || kind == "a") {
    into = static_cast<int64_t>(numberOf(op.items.at(1)));
    bool global = kind == "g";
    auto target = global ? runtime_.global() : runtime_.toObject(object(static_cast<int64_t>(numberOf(op.items.at(2)))));
    const auto &name = textOf(op.items.at(global ? 2 : 3));
    auto property = target.getProperty(runtime_, name.c_str());
    if (!property.isObject() || !property.getObject(runtime_).isFunction(runtime_)) {
      throw jsi::JSError(runtime_, name + " is not a function");
    }
    auto args = arguments(global ? 3 : 4);
    return property.getObject(runtime_).getFunction(runtime_).callWithThis(
        runtime_, target, static_cast<const jsi::Value *>(args.data()), args.size());
  }
  if (kind == "r") {
    into = static_cast<int64_t>(numberOf(op.items.at(1)));
    auto target = runtime_.toObject(object(static_cast<int64_t>(numberOf(op.items.at(2)))));
    return target.getProperty(runtime_, textOf(op.items.at(3)).c_str());
  }
  if (kind == "m") {
    // Many reads at once: [[object, name], ...]. An object already let go of reads as undefined.
    const auto &pairs = op.items.at(2).items;
    auto values = jsi::Array(runtime_, pairs.size());
    for (size_t i = 0; i < pairs.size(); i++) {
      auto found = objects_.find(static_cast<int64_t>(numberOf(pairs[i].items.at(0))));
      if (found != objects_.end()) {
        auto target = runtime_.toObject(found->second);
        values.setValueAtIndex(runtime_, i, target.getProperty(runtime_, textOf(pairs[i].items.at(1)).c_str()));
      }
    }
    return values;
  }
  if (kind == "w") {
    auto target = runtime_.toObject(object(static_cast<int64_t>(numberOf(op.items.at(1)))));
    target.setProperty(runtime_, textOf(op.items.at(2)).c_str(), decode(op.items.at(3), bytes, size));
    return jsi::Value::undefined();
  }
  if (kind == "f") {
    auto number = static_cast<int64_t>(numberOf(op.items.at(1)));
    if (number == 0) {
      return jsi::Value::undefined();
    }
    auto found = objects_.find(number);
    if (found != objects_.end()) {
      const auto &data = found->second;
      numbers_.erase(
          data->kind == ObjectData::Kind::Host ? static_cast<const void *>(data->host.get())
                                               : static_cast<const void *>(data.get()));
      objects_.erase(found);
    }
    return jsi::Value::undefined();
  }
  throw std::runtime_error("Bad message from the page: no operation " + kind);
}

Message Bridge::run(const std::string &json, const uint8_t *bytes, size_t size) {
  Message answer;
  try {
    auto ops = Reader(json).read();
    if (ops.type != Json::Type::Array) {
      throw std::runtime_error("Bad message from the page: a list of operations was wanted");
    }
    jsi::Value last = jsi::Value::undefined();
    int64_t into = 0;
    for (size_t i = 0; i < ops.items.size(); i++) {
      into = 0;
      last = runOne(ops.items[i], bytes, size, into);
      if (into != 0 && i + 1 < ops.items.size()) {
        // An object the page already numbered: keep it under that number. Only the last answer goes back.
        std::vector<uint8_t> unused;
        encode(last, unused, into);
      }
    }
    const auto &lastOp = ops.items.empty() ? ops : ops.items.back();
    if (lastOp.type == Json::Type::Array && !lastOp.items.empty() && textOf(lastOp.items[0]) == "a") {
      // A method that fills the arrays it was given: they go back, in the order they were given.
      answer.json = "{\"$filled\":[";
      for (size_t i = 0; i < given_.size(); i++) {
        answer.json += (i == 0 ? "" : ",") + encodeSlot(Slot::ofObject(given_[i]), answer.bytes, 0, 1);
      }
      answer.json += "]}";
    } else {
      answer.json = encode(last, answer.bytes, into);
    }
  } catch (const jsi::JSError &error) {
    auto value = runtime_.toSlot(error.value());
    std::string name = "Error";
    if (value.type == Slot::Type::Object) {
      auto found = value.object->properties.find("name");
      if (found != value.object->properties.end()) {
        name = found->second.text;
      }
    }
    answer.json = "{\"$e\":" + quote(error.getMessage()) + ",\"name\":" + quote(name) + "}";
    answer.bytes.clear();
  } catch (const std::exception &error) {
    answer.json = "{\"$e\":" + quote(error.what()) + ",\"name\":\"Error\"}";
    answer.bytes.clear();
  }
  return answer;
}

Message Bridge::drain() {
  for (auto &job : invoker_->take()) {
    try {
      job(runtime_);
    } catch (const std::exception &error) {
      events_.push_back("[\"error\"," + quote(error.what()) + "]");
    }
  }
  Message message;
  message.json = "[";
  for (size_t i = 0; i < events_.size(); i++) {
    message.json += (i == 0 ? "" : ",") + events_[i];
  }
  message.json += "]";
  message.bytes = std::move(eventBytes_);
  events_.clear();
  eventBytes_.clear();
  return message;
}

} // namespace sveltynx
