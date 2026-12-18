#import <Foundation/Foundation.h>
#import <Security/Security.h>

#include <lynx/registration.h>
#include <dlfcn.h>
#include <string>

// Lynx supplies its own N-API environment for these calls. The unsuffixed functions belong to Node.
extern "C" decltype(napi_create_function) napi_create_function_weak;
extern "C" decltype(napi_create_string_utf8) napi_create_string_utf8_weak;
extern "C" decltype(napi_get_cb_info) napi_get_cb_info_weak;
extern "C" decltype(napi_get_value_string_utf8) napi_get_value_string_utf8_weak;
extern "C" decltype(napi_set_named_property) napi_set_named_property_weak;

namespace {
NSDictionary* Failure(NSString* code, NSString* message) {
    return @{@"error": @{@"code": code, @"message": message}};
}

NSDictionary* Random(id size) {
    if (![size isKindOfClass:NSNumber.class] || CFGetTypeID((__bridge CFTypeRef)size) == CFBooleanGetTypeID() ||
        [size doubleValue] < 0 || [size doubleValue] > 65536 || [size doubleValue] != [size integerValue]) {
        return Failure(@"ERR_INVALID_ARGUMENT", @"Expected a whole byte count between 0 and 65536");
    }
    NSMutableData* data = [NSMutableData dataWithLength:[size unsignedIntegerValue]];
    if (data.length && SecRandomCopyBytes(kSecRandomDefault, data.length, data.mutableBytes) != errSecSuccess) {
        return Failure(@"ERR_SECURE_RANDOM", @"macOS could not generate secure random bytes");
    }
    return @{@"value": @{@"$bytes": [data base64EncodedStringWithOptions:0]}, @"bytes": @YES};
}

// audio-api.node (audio-api.mm) runs the Web Audio engine. Node loads it into the process's global
// namespace, so its entry point is found by name; without it the app has no @sveltynx/audio-api.
using AudioReply = void (*)(void*, const char*, size_t, const uint8_t*, size_t);
using AudioRun = int (*)(const char*, size_t, const uint8_t*, size_t, AudioReply, void*);

NSDictionary* RunAudio(NSArray* args) {
    static AudioRun run = reinterpret_cast<AudioRun>(dlsym(RTLD_DEFAULT, "sveltynx_desktop_audio_run"));
    if (!run) return Failure(@"ERR_MODULE_MISSING", @"The desktop host does not provide the native module AudioApi");
    NSString* json = args.count > 0 ? args[0] : nil;
    if (![json isKindOfClass:NSString.class]) return Failure(@"ERR_INVALID_ARGUMENT", @"Expected the operations as JSON");
    id encoded = args.count > 1 ? args[1] : nil;
    NSData* bytes = [encoded isKindOfClass:NSDictionary.class] && [encoded[@"$bytes"] isKindOfClass:NSString.class]
        ? [[NSData alloc] initWithBase64EncodedString:encoded[@"$bytes"] options:0] : nil;
    NSData* text = [json dataUsingEncoding:NSUTF8StringEncoding];
    __block NSDictionary* value = nil;
    void (^answer)(const char*, size_t, const uint8_t*, size_t) = ^(const char* out, size_t outSize, const uint8_t* data,
                                                                   size_t size) {
        NSString* reply = [[NSString alloc] initWithBytes:out length:outSize encoding:NSUTF8StringEncoding] ?: @"[]";
        value = size ? @{@"json": reply, @"bytes": @{@"$bytes": [[NSData dataWithBytes:data length:size]
                                                                    base64EncodedStringWithOptions:0]}}
                     : @{@"json": reply};
    };
    const int code = run(static_cast<const char*>(text.bytes), text.length, static_cast<const uint8_t*>(bytes.bytes),
                         bytes.length, [](void* context, const char* out, size_t outSize, const uint8_t* data,
                                          size_t size) {
        (*static_cast<void (^__strong *)(const char*, size_t, const uint8_t*, size_t)>(context))(out, outSize, data, size);
    }, &answer);
    if (code != 0) return Failure(@"ERR_AUDIO_API_CLOSED", @"The audio engine is closed");
    return @{@"value": value, @"bytes": @YES};
}

NSDictionary* Call(NSDictionary* request) {
    NSString* module = request[@"module"];
    NSString* method = request[@"method"];
    NSArray* args = [request[@"args"] isKindOfClass:NSArray.class] ? request[@"args"] : @[];
    if ([module isEqual:@"AudioApi"] && [method isEqual:@"run"]) {
        return RunAudio([args isKindOfClass:NSArray.class] ? args : @[]);
    }
    if ([module isEqual:@"WebCrypto"]) {
        if ([method isEqual:@"random"]) return Random(args.firstObject);
        if ([method isEqual:@"uuid"]) return @{@"value": NSUUID.UUID.UUIDString.lowercaseString};
    }
    NSString* message = [NSString stringWithFormat:@"Desktop %@.%@ has no synchronous implementation", module, method];
    return Failure(@"ERR_UNAVAILABLE", message);
}

napi_value Invoke(napi_env env, napi_callback_info info) {
    size_t count = 1;
    napi_value args[1];
    size_t length;
    if (napi_get_cb_info_weak(env, info, &count, args, nullptr, nullptr) != napi_ok || count != 1 ||
        napi_get_value_string_utf8_weak(env, args[0], nullptr, 0, &length) != napi_ok) return nullptr;
    std::string json(length + 1, '\0');
    if (napi_get_value_string_utf8_weak(env, args[0], json.data(), json.size(), &length) != napi_ok) return nullptr;
    @autoreleasepool {
        NSData* input = [NSData dataWithBytes:json.data() length:length];
        id parsed = [NSJSONSerialization JSONObjectWithData:input options:0 error:nil];
        NSDictionary* reply = [parsed isKindOfClass:NSDictionary.class] ? Call(parsed) :
            Failure(@"ERR_INVALID_ARGUMENT", @"Expected a synchronous native request");
        NSData* encoded = [NSJSONSerialization dataWithJSONObject:reply options:0 error:nil];
        napi_value result;
        if (!encoded || napi_create_string_utf8_weak(env, static_cast<const char*>(encoded.bytes),
                                                    encoded.length, &result) != napi_ok) return nullptr;
        return result;
    }
}

napi_value Create(napi_env env, napi_value exports, const char*, void*) {
    napi_value call;
    if (napi_create_function_weak(env, "call", NAPI_AUTO_LENGTH, Invoke, nullptr, &call) == napi_ok) {
        napi_set_named_property_weak(env, exports, "call", call);
    }
    return exports;
}
}  // namespace

LYNX_REGISTER_NATIVE_MODULE("SveltynxDesktopSync", Create, nullptr)
