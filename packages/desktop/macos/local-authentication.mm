#import <LocalAuthentication/LocalAuthentication.h>

#include "window-request.h"

namespace {
using sveltynx::desktop::Finish;
using sveltynx::desktop::FinishJSON;
using sveltynx::desktop::StringOption;

// Accessed on the AppKit main queue.
LAContext* activeContext;

NSString* ErrorName(NSError* error) {
    if (![error.domain isEqualToString:LAErrorDomain]) return @"unknown";
    switch (error.code) {
        case LAErrorSystemCancel: return @"system_cancel";
        case LAErrorAppCancel: return @"app_cancel";
        case LAErrorBiometryLockout: return @"lockout";
        case LAErrorUserFallback: return @"user_fallback";
        case LAErrorUserCancel: return @"user_cancel";
        case LAErrorBiometryNotAvailable: return @"not_available";
        case LAErrorInvalidContext: return @"invalid_context";
        case LAErrorBiometryNotEnrolled: return @"not_enrolled";
        case LAErrorPasscodeNotSet: return @"passcode_not_set";
        case LAErrorAuthenticationFailed: return @"authentication_failed";
        default: return @"unknown";
    }
}

void Status(napi_threadsafe_function callback) {
    LAContext* context = [[LAContext alloc] init];
    NSError* error = nil;
    BOOL available = [context canEvaluatePolicy:LAPolicyDeviceOwnerAuthenticationWithBiometrics
                                           error:&error];
    NSArray* types = context.biometryType == LABiometryTypeTouchID ? @[@1] : @[];
    BOOL enrolled = available || [ErrorName(error) isEqualToString:@"lockout"];
    BOOL owner = [context canEvaluatePolicy:LAPolicyDeviceOwnerAuthentication error:nullptr];
    FinishJSON(callback, @{@"hasHardware": @(types.count > 0), @"types": types,
                           @"isEnrolled": @(enrolled), @"level": @(enrolled ? 3 : (owner ? 1 : 0))});
}

void Authenticate(NSWindow* window, NSDictionary* options, napi_threadsafe_function callback) {
    if (!window) {
        FinishJSON(callback, @{@"success": @NO, @"error": @"app_cancel"});
        return;
    }

    if (activeContext) {
        FinishJSON(callback, @{@"success": @NO, @"error": @"app_cancel",
                               @"warning": @"Authentication is already in progress"});
        return;
    }

    NSString* reason = StringOption(options, @"promptMessage");
    if (!reason.length) {
        Finish(callback, @"Authentication requires a prompt message", true);
        return;
    }

    LAContext* context = [[LAContext alloc] init];
    context.localizedFallbackTitle = StringOption(options, @"fallbackLabel");
    context.localizedCancelTitle = StringOption(options, @"cancelLabel");
    activeContext = context;

    NSNotificationCenter* notifications = NSNotificationCenter.defaultCenter;
    id closing = [notifications addObserverForName:NSWindowWillCloseNotification object:window
                                             queue:nil usingBlock:^(NSNotification*) {
        [context invalidate];
    }];
    id disableFallback = options[@"disableDeviceFallback"];
    LAPolicy policy = [disableFallback isKindOfClass:NSNumber.class] && [disableFallback boolValue]
        ? LAPolicyDeviceOwnerAuthenticationWithBiometrics : LAPolicyDeviceOwnerAuthentication;
    [context evaluatePolicy:policy localizedReason:reason reply:^(BOOL success, NSError* error) {
        dispatch_async(dispatch_get_main_queue(), ^{
            [notifications removeObserver:closing];
            activeContext = nil;
            FinishJSON(callback, success ? @{@"success": @YES}
                                         : @{@"success": @NO, @"error": ErrorName(error)});
        });
    }];
}
}  // namespace

napi_value LocalAuthentication(napi_env env, napi_callback_info info) {
    NSView* view;
    NSDictionary* options;
    napi_threadsafe_function callback;
    if (!sveltynx::desktop::ReadWindowRequest(env, info, "Sveltynx local authentication",
                                             view, options, callback)) return nullptr;
    dispatch_async(dispatch_get_main_queue(), ^{
        NSString* method = StringOption(options, @"method");
        if ([method isEqualToString:@"status"]) Status(callback);
        else if ([method isEqualToString:@"authenticate"]) Authenticate(view.window, options, callback);
        else Finish(callback, @"Unknown local authentication method", true);
    });
    return nullptr;
}
