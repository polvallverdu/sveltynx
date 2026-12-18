#import <LocalAuthentication/LocalAuthentication.h>
#import <Security/Security.h>

#include "window-request.h"

namespace {
using sveltynx::desktop::FinishJSON;
using sveltynx::desktop::ReadOptions;
using sveltynx::desktop::ReadReply;
using sveltynx::desktop::StringOption;

NSDictionary* Failure(NSString* code, NSString* message) {
    return @{@"error": @{@"code": code, @"message": message}};
}

NSDictionary* Status(OSStatus status) {
    if (status == errSecSuccess || status == errSecItemNotFound) return @{@"value": NSNull.null};
    NSString* code = @"ERR_KEYCHAIN";
    if (status == errSecMissingEntitlement) code = @"ERR_KEYCHAIN_ENTITLEMENT";
    if (status == errSecUserCanceled || status == errSecAuthFailed ||
        status == errSecInteractionNotAllowed) code = @"ERR_AUTHENTICATION";
    NSString* message = CFBridgingRelease(SecCopyErrorMessageString(status, nullptr));
    return Failure(code, message ?: [NSString stringWithFormat:@"Keychain returned %d", status]);
}

bool HasDataProtection() {
    static const bool supported = [] {
        SecTaskRef task = SecTaskCreateFromSelf(nullptr);
        if (!task) return false;
        id application = CFBridgingRelease(
            SecTaskCopyValueForEntitlement(task, CFSTR("com.apple.application-identifier"), nullptr));
        id groups = CFBridgingRelease(
            SecTaskCopyValueForEntitlement(task, CFSTR("keychain-access-groups"), nullptr));
        CFRelease(task);
        return ([application isKindOfClass:NSString.class] && [application length] > 0) ||
               ([groups isKindOfClass:NSArray.class] && [groups count] > 0);
    }();
    return supported;
}

CFStringRef Accessibility(NSNumber* level, bool locked) {
    if (!level) return locked ? kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly
                             : kSecAttrAccessibleWhenUnlocked;
    switch (level.integerValue) {
        case 0: case 2: return kSecAttrAccessibleAfterFirstUnlock;
        case 1: case 4: return kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly;
        case 3: return kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly;
        case 6: return kSecAttrAccessibleWhenUnlockedThisDeviceOnly;
        default: return kSecAttrAccessibleWhenUnlocked;
    }
}

NSMutableDictionary* Query(NSString* owner, NSString* key, NSString* group,
                           NSDictionary* options, bool useProtection, bool locked) {
    NSString* service = StringOption(options, @"keychainService") ?: @"app";
    NSString* name = [NSString stringWithFormat:@"dev.sveltynx.store:%lu:%@:%@:%@",
                     owner.length, owner, service, locked ? @"auth" : @"no-auth"];
    NSMutableDictionary* query = [@{
        (__bridge id)kSecClass: (__bridge id)kSecClassGenericPassword,
        (__bridge id)kSecAttrService: name,
        (__bridge id)kSecAttrAccount: key,
    } mutableCopy];
    if (useProtection) query[(__bridge id)kSecUseDataProtectionKeychain] = @YES;
    if (group) query[(__bridge id)kSecAttrAccessGroup] = group;
    return query;
}

void AllowAuthentication(NSMutableDictionary* query, NSDictionary* options, bool interactive) {
    LAContext* context = [[LAContext alloc] init];
    context.interactionNotAllowed = !interactive;
    NSString* reason = StringOption(options, @"authenticationPrompt");
    if (reason.length) context.localizedReason = reason;
    query[(__bridge id)kSecUseAuthenticationContext] = context;
}

NSDictionary* Read(NSMutableDictionary* query, NSDictionary* options, bool locked, OSStatus& status) {
    AllowAuthentication(query, options, locked);
    query[(__bridge id)kSecReturnData] = @YES;
    query[(__bridge id)kSecMatchLimit] = (__bridge id)kSecMatchLimitOne;
    CFTypeRef found = nullptr;
    status = SecItemCopyMatching((__bridge CFDictionaryRef)query, &found);
    if (status != errSecSuccess) return Status(status);
    NSData* data = CFBridgingRelease(found);
    NSString* value = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    return @{@"value": value ?: NSNull.null};
}

OSStatus Write(NSMutableDictionary* query, NSDictionary* options, NSNumber* level,
               NSData* data, bool useProtection, bool locked) {
    NSMutableDictionary* item = [query mutableCopy];
    item[(__bridge id)kSecValueData] = data;
    if (locked) {
        SecAccessControlRef access = SecAccessControlCreateWithFlags(
            nullptr, Accessibility(level, true), kSecAccessControlBiometryCurrentSet, nullptr);
        if (!access) return errSecParam;
        item[(__bridge id)kSecAttrAccessControl] = CFBridgingRelease(access);
    } else if (useProtection) {
        item[(__bridge id)kSecAttrAccessible] = (__bridge id)Accessibility(level, false);
    }

    OSStatus status = SecItemAdd((__bridge CFDictionaryRef)item, nullptr);
    if (status != errSecDuplicateItem) return status;
    NSMutableDictionary* change = [@{(__bridge id)kSecValueData: data} mutableCopy];
    if (level && !locked) {
        change[(__bridge id)kSecAttrAccessible] = (__bridge id)Accessibility(level, false);
    }
    AllowAuthentication(query, options, locked);
    status = SecItemUpdate((__bridge CFDictionaryRef)query, (__bridge CFDictionaryRef)change);
    return status == errSecItemNotFound ? SecItemAdd((__bridge CFDictionaryRef)item, nullptr) : status;
}

NSDictionary* Execute(NSDictionary* request) {
    NSString* app = StringOption(request, @"app");
    NSString* key = StringOption(request, @"key");
    NSString* method = StringOption(request, @"method");
    id suppliedOptions = request[@"options"];
    NSDictionary* options = [suppliedOptions isKindOfClass:NSDictionary.class] ? suppliedOptions : @{};
    if (!app.length || !key.length) return Failure(@"ERR_INVALID_ARGUMENT", @"Expected an app ID and a key");
    for (NSString* name in @[@"keychainService", @"accessGroup", @"authenticationPrompt"]) {
        id value = options[name];
        if (value && value != NSNull.null && ![value isKindOfClass:NSString.class]) {
            return Failure(@"ERR_INVALID_ARGUMENT", [name stringByAppendingString:@" must be a string"]);
        }
    }
    NSString* group = StringOption(options, @"accessGroup");
    NSString* owner = group ?: app;
    id protection = options[@"requireAuthentication"];
    if (protection && protection != NSNull.null && CFGetTypeID((__bridge CFTypeRef)protection) != CFBooleanGetTypeID()) {
        return Failure(@"ERR_INVALID_ARGUMENT", @"requireAuthentication must be a boolean");
    }
    const bool locked = protection != NSNull.null && [protection boolValue];
    id suppliedLevel = options[@"keychainAccessible"];
    NSNumber* level = [suppliedLevel isKindOfClass:NSNumber.class] ? suppliedLevel : nil;
    if (suppliedLevel && suppliedLevel != NSNull.null &&
        (!level || CFGetTypeID((__bridge CFTypeRef)level) == CFBooleanGetTypeID() ||
         level.integerValue < 0 || level.integerValue > 6 || level.doubleValue != level.integerValue)) {
        return Failure(@"ERR_INVALID_ARGUMENT", @"Invalid keychainAccessible value");
    }
    const bool useProtection = HasDataProtection();
    if (!useProtection && (locked || group || level)) {
        return Failure(@"ERR_KEYCHAIN_ENTITLEMENT",
                       @"This Keychain option requires a signed app with Keychain entitlements");
    }

    if ([method isEqualToString:@"get"]) {
        if (useProtection) {
            OSStatus status;
            auto value = Read(Query(owner, key, group, options, true, true), options, true, status);
            if (locked || status != errSecItemNotFound) return value;
        }
        OSStatus status;
        return Read(Query(owner, key, group, options, useProtection, false), options, false, status);
    }

    if ([method isEqualToString:@"set"]) {
        NSString* value = StringOption(request, @"value");
        if (!value) return Failure(@"ERR_INVALID_ARGUMENT", @"Expected a string value");
        NSData* data = [value dataUsingEncoding:NSUTF8StringEncoding];
        if (!data) return Failure(@"ERR_INVALID_ARGUMENT", @"The value is not valid UTF-8");
        OSStatus status = Write(Query(owner, key, group, options, useProtection, locked),
                                options, level, data, useProtection, locked);
        if (status != errSecSuccess) return Status(status);
        if (useProtection) {
            auto other = Query(owner, key, group, options, true, !locked);
            AllowAuthentication(other, options, false);
            return Status(SecItemDelete((__bridge CFDictionaryRef)other));
        }
        return Status(status);
    }

    if ([method isEqualToString:@"delete"]) {
        auto query = Query(owner, key, group, options, useProtection, false);
        AllowAuthentication(query, options, false);
        OSStatus status = SecItemDelete((__bridge CFDictionaryRef)query);
        if (!useProtection || (status != errSecSuccess && status != errSecItemNotFound)) {
            return Status(status);
        }
        auto protectedQuery = Query(owner, key, group, options, true, true);
        AllowAuthentication(protectedQuery, options, locked);
        return Status(SecItemDelete((__bridge CFDictionaryRef)protectedQuery));
    }

    return Failure(@"ERR_METHOD_MISSING", @"Unknown SecureStore method");
}
}  // namespace

napi_value KeychainRequest(napi_env env, napi_callback_info info) {
    size_t argc = 2;
    napi_value args[2];
    if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc != 2) {
        napi_throw_type_error(env, nullptr, "Expected secure store options and a callback");
        return nullptr;
    }
    NSDictionary* request = ReadOptions(env, args[0]);
    napi_threadsafe_function callback;
    if (!request || !ReadReply(env, args[1], "Sveltynx Keychain", callback)) return nullptr;

    static dispatch_queue_t queue = dispatch_queue_create("dev.sveltynx.keychain", DISPATCH_QUEUE_SERIAL);
    dispatch_async(queue, ^{
        FinishJSON(callback, Execute(request));
    });
    return nullptr;
}

napi_value KeychainBiometrics(napi_env env, napi_callback_info) {
    const bool supported = HasDataProtection() &&
        [[[LAContext alloc] init] canEvaluatePolicy:LAPolicyDeviceOwnerAuthenticationWithBiometrics
                                              error:nullptr];
    napi_value value;
    napi_get_boolean(env, supported, &value);
    return value;
}
