// SveltynxDesktopSync, the Lynx native module that answers the page's synchronous calls, as
// macos/synchronous-modules.mm does on the Mac: WebCrypto's random bytes and UUIDs, and the Web Audio
// engine's operations, which audio-api.node runs.

#include <windows.h>

#include <bcrypt.h>
#include <lynx/registration.h>
#include <rpc.h>
#include <wincrypt.h>

#include <cmath>
#include <string>
#include <vector>

#include "json.h"

// Lynx supplies its own N-API environment for these calls. The unsuffixed functions belong to Node.
extern "C" decltype(napi_create_function) napi_create_function_weak;
extern "C" decltype(napi_create_string_utf8) napi_create_string_utf8_weak;
extern "C" decltype(napi_get_cb_info) napi_get_cb_info_weak;
extern "C" decltype(napi_get_value_string_utf8) napi_get_value_string_utf8_weak;
extern "C" decltype(napi_set_named_property) napi_set_named_property_weak;

namespace sveltynx::win {
namespace {
std::string Quote(const std::string& text) {
    std::string out = "\"";
    for (const unsigned char c : text) {
        if (c == '"' || c == '\\') out += '\\', out += (char)c;
        else if (c < 0x20) {
            char escaped[8];
            sprintf_s(escaped, "\\u%04x", c);
            out += escaped;
        } else out += (char)c;
    }
    return out + "\"";
}

std::string Failure(const std::string& code, const std::string& message) {
    return "{\"error\":{\"code\":" + Quote(code) + ",\"message\":" + Quote(message) + "}}";
}

std::string Base64(const uint8_t* data, size_t size) {
    if (!size) return {};
    DWORD length = 0;
    CryptBinaryToStringA(data, (DWORD)size, CRYPT_STRING_BASE64 | CRYPT_STRING_NOCRLF, nullptr, &length);
    std::string out(length, '\0');
    CryptBinaryToStringA(data, (DWORD)size, CRYPT_STRING_BASE64 | CRYPT_STRING_NOCRLF, out.data(), &length);
    out.resize(length);
    return out;
}

std::vector<uint8_t> Bytes(const std::string& base64) {
    DWORD size = 0;
    if (base64.empty() ||
        !CryptStringToBinaryA(base64.data(), (DWORD)base64.size(), CRYPT_STRING_BASE64, nullptr, &size, nullptr, nullptr)) {
        return {};
    }
    std::vector<uint8_t> out(size);
    CryptStringToBinaryA(base64.data(), (DWORD)base64.size(), CRYPT_STRING_BASE64, out.data(), &size, nullptr, nullptr);
    out.resize(size);
    return out;
}

std::string Random(const json::Value& size) {
    const double count = size.number;
    if (size.type != json::Value::Number || count < 0 || count > 65536 || count != std::floor(count)) {
        return Failure("ERR_INVALID_ARGUMENT", "Expected a whole byte count between 0 and 65536");
    }
    std::vector<uint8_t> data((size_t)count);
    if (!data.empty() && !BCRYPT_SUCCESS(BCryptGenRandom(nullptr, data.data(), (ULONG)data.size(),
                                                         BCRYPT_USE_SYSTEM_PREFERRED_RNG))) {
        return Failure("ERR_SECURE_RANDOM", "Windows could not generate secure random bytes");
    }
    return "{\"value\":{\"$bytes\":" + Quote(Base64(data.data(), data.size())) + "},\"bytes\":true}";
}

std::string Uuid() {
    UUID uuid;
    UuidCreate(&uuid);
    RPC_CSTR text = nullptr;
    UuidToStringA(&uuid, &text);
    const std::string value = reinterpret_cast<const char*>(text);  // Lower case already.
    RpcStringFreeA(&text);
    return "{\"value\":" + Quote(value) + "}";
}

// audio-api.node runs the Web Audio engine and exports its entry point by name; without it loaded the
// app has no @sveltynx/audio-api.
using AudioReply = void (*)(void*, const char*, size_t, const uint8_t*, size_t);
using AudioRun = int (*)(const char*, size_t, const uint8_t*, size_t, AudioReply, void*);

std::string RunAudio(const json::Value& args) {
    HMODULE engine = GetModuleHandleW(L"audio-api.node");
    const auto run = engine ? reinterpret_cast<AudioRun>(GetProcAddress(engine, "sveltynx_desktop_audio_run")) : nullptr;
    if (!run) return Failure("ERR_MODULE_MISSING", "The desktop host does not provide the native module AudioApi");
    const json::Value& operations = args.items.size() > 0 ? args.items[0] : json::Value();
    if (operations.type != json::Value::String) return Failure("ERR_INVALID_ARGUMENT", "Expected the operations as JSON");
    std::vector<uint8_t> bytes;
    if (args.items.size() > 1) bytes = Bytes(args.items[1].Get("$bytes").text);
    std::string value;
    const int code = run(
        operations.text.data(), operations.text.size(), bytes.data(), bytes.size(),
        [](void* context, const char* out, size_t outSize, const uint8_t* data, size_t size) {
            const std::string reply = outSize ? std::string(out, outSize) : "[]";
            *static_cast<std::string*>(context) =
                "{\"json\":" + Quote(reply) +
                (size ? ",\"bytes\":{\"$bytes\":" + Quote(Base64(data, size)) + "}" : std::string()) + "}";
        },
        &value);
    if (code != 0) return Failure("ERR_AUDIO_API_CLOSED", "The audio engine is closed");
    return "{\"value\":" + (value.empty() ? std::string("{\"json\":\"[]\"}") : value) + ",\"bytes\":true}";
}

std::string Call(const json::Value& request) {
    const std::string module = request.Get("module").text, method = request.Get("method").text;
    const json::Value& args = request.Get("args");
    if (module == "AudioApi" && method == "run") return RunAudio(args);
    if (module == "WebCrypto") {
        if (method == "random") return Random(args.items.empty() ? json::Value() : args.items[0]);
        if (method == "uuid") return Uuid();
    }
    return Failure("ERR_UNAVAILABLE", "Desktop " + module + "." + method + " has no synchronous implementation");
}

napi_value Invoke(napi_env env, napi_callback_info info) {
    size_t count = 1;
    napi_value args[1];
    size_t length = 0;
    if (napi_get_cb_info_weak(env, info, &count, args, nullptr, nullptr) != napi_ok || count != 1 ||
        napi_get_value_string_utf8_weak(env, args[0], nullptr, 0, &length) != napi_ok) {
        return nullptr;
    }
    std::string text(length + 1, '\0');
    if (napi_get_value_string_utf8_weak(env, args[0], text.data(), text.size(), &length) != napi_ok) return nullptr;
    text.resize(length);
    const json::Value request = json::Parse(text);
    const std::string reply = request.type == json::Value::Object
                                  ? Call(request)
                                  : Failure("ERR_INVALID_ARGUMENT", "Expected a synchronous native request");
    napi_value result;
    if (napi_create_string_utf8_weak(env, reply.data(), reply.size(), &result) != napi_ok) return nullptr;
    return result;
}

napi_value Create(napi_env env, napi_value exports, const char*, void*) {
    napi_value call;
    if (napi_create_function_weak(env, "call", NAPI_AUTO_LENGTH, Invoke, nullptr, &call) == napi_ok) {
        napi_set_named_property_weak(env, exports, "call", call);
    }
    return exports;
}
}  // namespace

void RegisterSyncModule() { lynx::registration::RegisterNativeModule("SveltynxDesktopSync", Create, nullptr); }
}  // namespace sveltynx::win
