#import <CommonCrypto/CommonDigest.h>

#include <limits>

#include "window-request.h"

napi_value LegacyDigest(napi_env env, napi_callback_info info) {
    napi_value args[2];
    size_t argc = 2;
    void* bytes;
    size_t length;
    if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc != 2 ||
        napi_get_buffer_info(env, args[1], &bytes, &length) != napi_ok ||
        length > std::numeric_limits<CC_LONG>::max()) {
        napi_throw_type_error(env, nullptr, "Expected an algorithm and a buffer up to 4 GiB");
        return nullptr;
    }
    NSString* algorithm = sveltynx::desktop::ReadText(env, args[0]);
    unsigned char digest[16];
    // CommonCrypto supplies these legacy digests for callers that use existing formats.
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    if ([algorithm isEqualToString:@"MD2"]) CC_MD2(bytes, static_cast<CC_LONG>(length), digest);
    else if ([algorithm isEqualToString:@"MD4"]) CC_MD4(bytes, static_cast<CC_LONG>(length), digest);
#pragma clang diagnostic pop
    else {
        napi_throw_type_error(env, nullptr, "Expected MD2 or MD4");
        return nullptr;
    }
    NSData* data = [NSData dataWithBytes:digest length:sizeof(digest)];
    NSString* encoded = [data base64EncodedStringWithOptions:0];
    napi_value value;
    napi_create_string_utf8(env, encoded.UTF8String, NAPI_AUTO_LENGTH, &value);
    return value;
}
