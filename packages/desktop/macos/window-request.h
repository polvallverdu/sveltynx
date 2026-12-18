#pragma once

#import <AppKit/AppKit.h>

#include <cstring>
#include <memory>
#include <node_api.h>
#include <optional>
#include <string>

namespace sveltynx::desktop {
struct Result {
    bool error;
    std::optional<std::string> value;
};

inline NSString* ReadText(napi_env env, napi_value value) {
    size_t length;
    if (napi_get_value_string_utf8(env, value, nullptr, 0, &length) != napi_ok) return nil;
    std::string buffer(length + 1, '\0');
    if (napi_get_value_string_utf8(env, value, buffer.data(), buffer.size(), &length) != napi_ok) {
        return nil;
    }
    return [[NSString alloc] initWithBytes:buffer.data() length:length encoding:NSUTF8StringEncoding];
}

inline void Deliver(napi_env env, napi_value callback, void*, void* data) {
    std::unique_ptr<Result> reply(static_cast<Result*>(data));
    if (!env || !callback) return;
    napi_value receiver;
    napi_get_undefined(env, &receiver);
    napi_value arguments[2];
    napi_get_null(env, &arguments[0]);
    napi_get_null(env, &arguments[1]);
    if (reply->value) {
        const std::string& value = *reply->value;
        napi_create_string_utf8(env, value.data(), value.size(), &arguments[reply->error ? 0 : 1]);
    }
    napi_call_function(env, receiver, callback, 2, arguments, nullptr);
}

inline void Finish(napi_threadsafe_function callback, NSString* value, bool error = false) {
    auto reply = std::make_unique<Result>();
    reply->error = error;
    if (value) reply->value = value.UTF8String ?: "";
    if (napi_call_threadsafe_function(callback, reply.get(), napi_tsfn_nonblocking) == napi_ok) {
        reply.release();
    }
    napi_release_threadsafe_function(callback, napi_tsfn_release);
}

inline NSString* StringOption(NSDictionary* options, NSString* key) {
    id value = options[key];
    return [value isKindOfClass:NSString.class] ? value : nil;
}

inline NSDictionary* ReadOptions(napi_env env, napi_value value) {
    NSString* encoded = ReadText(env, value);
    NSData* json = [encoded dataUsingEncoding:NSUTF8StringEncoding];
    id decoded = json ? [NSJSONSerialization JSONObjectWithData:json options:0 error:nullptr] : nil;
    if (![decoded isKindOfClass:NSDictionary.class]) {
        napi_throw_type_error(env, nullptr, "Expected encoded native options");
        return nil;
    }
    return decoded;
}

inline bool ReadReply(napi_env env, napi_value value, const char* operation,
                      napi_threadsafe_function& callback) {
    napi_value name;
    napi_create_string_utf8(env, operation, NAPI_AUTO_LENGTH, &name);
    if (napi_create_threadsafe_function(env, value, nullptr, name, 0, 1, nullptr, nullptr,
                                      nullptr, Deliver, &callback) != napi_ok) {
        napi_throw_type_error(env, nullptr, "Expected a native callback");
        return false;
    }
    napi_unref_threadsafe_function(env, callback);
    return true;
}

inline NSView* ReadWindowHandle(napi_env env, napi_value value) {
    void* data;
    size_t length;
    if (napi_get_buffer_info(env, value, &data, &length) != napi_ok || length != sizeof(void*)) {
        return nil;
    }
    void* pointer;
    std::memcpy(&pointer, data, sizeof(pointer));
    return (__bridge NSView*)pointer;
}

inline bool ReadWindowRequest(napi_env env, napi_callback_info info, const char* operation,
                              NSView* __strong& view, NSDictionary* __strong& options, napi_threadsafe_function& callback) {
    size_t argc = 3;
    napi_value args[3];
    if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc != 3 ||
        !(view = ReadWindowHandle(env, args[0]))) {
        napi_throw_type_error(env, nullptr, "Expected a Lynxtron window handle, options and callback");
        return false;
    }
    options = ReadOptions(env, args[1]);
    if (!options || !ReadReply(env, args[2], operation, callback)) return false;
    return true;
}

inline void FinishJSON(napi_threadsafe_function callback, NSDictionary* result) {
    NSData* data = [NSJSONSerialization dataWithJSONObject:result options:0 error:nullptr];
    NSString* json = data ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : nil;
    if (!json) Finish(callback, @"Could not encode the macOS native response", true);
    else Finish(callback, json);
}
}  // namespace sveltynx::desktop
