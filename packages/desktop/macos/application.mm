#import <Foundation/Foundation.h>

#include <node_api.h>

namespace {
NSString* InfoString(NSBundle* bundle, NSString* key) {
    id value = [bundle objectForInfoDictionaryKey:key];
    return [value isKindOfClass:NSString.class] && [value length] ? value : nil;
}

id Milliseconds(NSURL* url, NSURLResourceKey key) {
    NSDate* date;
    if (![url getResourceValue:&date forKey:key error:nil] || ![date isKindOfClass:NSDate.class]) {
        return NSNull.null;
    }
    return @(date.timeIntervalSince1970 * 1000);
}
}  // namespace

// What the running app bundle says about itself, as ApplicationModule.swift reads it on iOS. The
// dates are those of the bundle folder: when it was made and when it was put where it is.
napi_value ReadApplication(napi_env env, napi_callback_info info) {
    NSBundle* bundle = NSBundle.mainBundle;
    NSURL* url = bundle.bundleURL;
    NSDictionary* value = @{
        @"applicationName": InfoString(bundle, @"CFBundleDisplayName") ?: InfoString(bundle, @"CFBundleName")
            ?: NSNull.null,
        @"applicationId": bundle.bundleIdentifier ?: NSNull.null,
        @"nativeApplicationVersion": InfoString(bundle, @"CFBundleShortVersionString") ?: NSNull.null,
        @"nativeBuildVersion": InfoString(bundle, @"CFBundleVersion") ?: NSNull.null,
        @"bundlePath": url.path ?: NSNull.null,
        @"createdAt": Milliseconds(url, NSURLCreationDateKey),
        @"addedAt": Milliseconds(url, NSURLAddedToDirectoryDateKey),
    };
    NSData* encoded = [NSJSONSerialization dataWithJSONObject:value options:0 error:nullptr];
    if (!encoded) {
        napi_throw_error(env, nullptr, "Could not serialize the macOS bundle information");
        return nullptr;
    }
    napi_value result;
    napi_create_string_utf8(env, static_cast<const char*>(encoded.bytes), encoded.length, &result);
    return result;
}
