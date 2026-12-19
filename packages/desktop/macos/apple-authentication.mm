#import <AuthenticationServices/AuthenticationServices.h>
#import <Security/Security.h>

#include "window-request.h"

// Sign in with Apple, as AppleAuthenticationModule.swift does it on iOS. macOS only answers apps that
// are signed with the com.apple.developer.applesignin entitlement and a provisioning profile.

using sveltynx::desktop::Result;

@interface SveltynxAppleAuthorization
    : NSObject <ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding>
@property(nonatomic) ASAuthorizationController* controller;
@property(nonatomic, weak) NSWindow* window;
@property(nonatomic) napi_threadsafe_function callback;
@end

namespace {
using sveltynx::desktop::FinishJSON;
using sveltynx::desktop::StringOption;

// Accessed on the AppKit main queue.
SveltynxAppleAuthorization* active;
napi_threadsafe_function revokedEvents;
id revokedObserver;

void Reply(napi_threadsafe_function callback, id value) {
    FinishJSON(callback, @{@"value": value ?: NSNull.null});
}

void Fail(napi_threadsafe_function callback, NSString* code, NSString* message) {
    FinishJSON(callback, @{@"error": @{@"code": code, @"message": message ?: @"Sign in with Apple failed"}});
}

bool IsSignedForAppleSignIn() {
    SecTaskRef task = SecTaskCreateFromSelf(kCFAllocatorDefault);
    if (!task) return false;
    CFTypeRef value = SecTaskCopyValueForEntitlement(task, CFSTR("com.apple.developer.applesignin"), nullptr);
    CFRelease(task);
    bool signedForIt = value && CFGetTypeID(value) == CFArrayGetTypeID() && CFArrayGetCount((CFArrayRef)value) > 0;
    if (value) CFRelease(value);
    return signedForIt;
}

NSString* const unsigned_message =
    @"Sign in with Apple needs a Mac app signed with the com.apple.developer.applesignin entitlement and a "
    @"provisioning profile. The development build is ad-hoc signed.";

id Text(NSData* data) {
    NSString* text = data ? [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] : nil;
    return text ?: NSNull.null;
}

id Value(id value) { return value ?: NSNull.null; }

void Request(NSWindow* window, NSDictionary* options, napi_threadsafe_function callback) {
    if (!IsSignedForAppleSignIn()) return Fail(callback, @"ERR_UNAVAILABLE", unsigned_message);
    if (active) return Fail(callback, @"ERR_REQUEST_FAILED", @"An Apple authorization request is already open");
    if (!window) return Fail(callback, @"ERR_REQUEST_FAILED", @"The app has no window for Apple authorization");

    ASAuthorizationAppleIDRequest* request = [[ASAuthorizationAppleIDProvider new] createRequest];
    NSArray<ASAuthorizationOpenIDOperation>* operations = @[
        ASAuthorizationOperationImplicit, ASAuthorizationOperationLogin, ASAuthorizationOperationRefresh,
        ASAuthorizationOperationLogout,
    ];
    id operation = options[@"requestedOperation"];
    NSInteger index = [operation isKindOfClass:NSNumber.class] ? [operation integerValue] : 0;
    if (index < 0 || index >= (NSInteger)operations.count) {
        return Fail(callback, @"ERR_INVALID_ARGUMENT", @"Unknown Apple authorization operation");
    }
    request.requestedOperation = operations[index];
    NSMutableArray<ASAuthorizationScope>* scopes = [NSMutableArray array];
    id requested = options[@"requestedScopes"];
    for (id scope in [requested isKindOfClass:NSArray.class] ? requested : @[]) {
        NSInteger value = [scope isKindOfClass:NSNumber.class] ? [scope integerValue] : -1;
        if (value == 0) [scopes addObject:ASAuthorizationScopeFullName];
        else if (value == 1) [scopes addObject:ASAuthorizationScopeEmail];
        else return Fail(callback, @"ERR_INVALID_ARGUMENT", @"Unknown Apple authorization scope");
    }
    request.requestedScopes = scopes;
    request.user = StringOption(options, @"user");
    request.state = StringOption(options, @"state");
    request.nonce = StringOption(options, @"nonce");

    SveltynxAppleAuthorization* flow = [SveltynxAppleAuthorization new];
    flow.controller = [[ASAuthorizationController alloc] initWithAuthorizationRequests:@[request]];
    flow.controller.delegate = flow;
    flow.controller.presentationContextProvider = flow;
    flow.window = window;
    flow.callback = callback;
    active = flow;
    [flow.controller performRequests];
}

void CredentialState(NSArray* args, napi_threadsafe_function callback) {
    NSString* user = args.count && [args[0] isKindOfClass:NSString.class] ? args[0] : nil;
    if (!user) return Fail(callback, @"ERR_INVALID_ARGUMENT", @"Expected the user's identifier");
    if (!IsSignedForAppleSignIn()) return Fail(callback, @"ERR_UNAVAILABLE", unsigned_message);
    [[ASAuthorizationAppleIDProvider new]
        getCredentialStateForUserID:user
                         completion:^(ASAuthorizationAppleIDProviderCredentialState state, NSError*) {
        NSInteger value = 2;
        switch (state) {
            case ASAuthorizationAppleIDProviderCredentialRevoked: value = 0; break;
            case ASAuthorizationAppleIDProviderCredentialAuthorized: value = 1; break;
            case ASAuthorizationAppleIDProviderCredentialNotFound: value = 2; break;
            case ASAuthorizationAppleIDProviderCredentialTransferred: value = 3; break;
        }
        Reply(callback, @(value));
    }];
}

void EmitRevoked() {
    if (!revokedEvents) return;
    auto result = std::make_unique<Result>();
    result->error = false;
    result->value = "{}";
    if (napi_call_threadsafe_function(revokedEvents, result.get(), napi_tsfn_nonblocking) == napi_ok) {
        result.release();
    }
}
}  // namespace

@implementation SveltynxAppleAuthorization
- (ASPresentationAnchor)presentationAnchorForAuthorizationController:(ASAuthorizationController*)controller {
    return self.window ?: NSApp.keyWindow;
}

- (napi_threadsafe_function)take {
    napi_threadsafe_function callback = self.callback;
    self.callback = nullptr;
    if (active == self) active = nil;
    return callback;
}

- (void)authorizationController:(ASAuthorizationController*)controller
    didCompleteWithAuthorization:(ASAuthorization*)authorization {
    napi_threadsafe_function callback = [self take];
    if (!callback) return;
    if (![authorization.credential isKindOfClass:ASAuthorizationAppleIDCredential.class]) {
        return Fail(callback, @"ERR_REQUEST_INVALID_RESPONSE", @"Apple gave no Apple ID credential");
    }
    ASAuthorizationAppleIDCredential* credential = (ASAuthorizationAppleIDCredential*)authorization.credential;
    NSPersonNameComponents* name = credential.fullName;
    id fullName = name ? @{
        @"namePrefix": Value(name.namePrefix),
        @"givenName": Value(name.givenName),
        @"middleName": Value(name.middleName),
        @"familyName": Value(name.familyName),
        @"nameSuffix": Value(name.nameSuffix),
        @"nickname": Value(name.nickname),
    } : NSNull.null;
    Reply(callback, @{
        @"user": Value(credential.user),
        @"state": Value(credential.state),
        @"fullName": fullName,
        @"email": Value(credential.email),
        @"realUserStatus": @(credential.realUserStatus),
        @"identityToken": Text(credential.identityToken),
        @"authorizationCode": Text(credential.authorizationCode),
    });
}

- (void)authorizationController:(ASAuthorizationController*)controller didCompleteWithError:(NSError*)error {
    napi_threadsafe_function callback = [self take];
    if (!callback) return;
    NSString* code = @"ERR_REQUEST_UNKNOWN";
    if ([error.domain isEqualToString:ASAuthorizationErrorDomain]) {
        switch (error.code) {
            case ASAuthorizationErrorCanceled: code = @"ERR_REQUEST_CANCELED"; break;
            case ASAuthorizationErrorFailed: code = @"ERR_REQUEST_FAILED"; break;
            case ASAuthorizationErrorInvalidResponse: code = @"ERR_REQUEST_INVALID_RESPONSE"; break;
            case ASAuthorizationErrorNotHandled: code = @"ERR_REQUEST_NOT_HANDLED"; break;
            default: break;
        }
    }
    Fail(callback, code, error.localizedDescription);
}
@end

napi_value AppleAuthenticationRequest(napi_env env, napi_callback_info info) {
    using namespace sveltynx::desktop;
    NSView* view;
    NSDictionary* options;
    napi_threadsafe_function callback;
    if (!ReadWindowRequest(env, info, "Sveltynx Apple authentication", view, options, callback)) return nullptr;
    dispatch_async(dispatch_get_main_queue(), ^{
        NSString* method = StringOption(options, @"method");
        NSArray* args = [options[@"args"] isKindOfClass:NSArray.class] ? options[@"args"] : @[];
        NSDictionary* first = args.count && [args[0] isKindOfClass:NSDictionary.class] ? args[0] : @{};
        if ([method isEqual:@"isAvailable"]) Reply(callback, @(IsSignedForAppleSignIn()));
        else if ([method isEqual:@"request"]) Request(view.window, first, callback);
        else if ([method isEqual:@"credentialState"]) CredentialState(args, callback);
        else Fail(callback, @"ERR_METHOD_MISSING", @"Unknown macOS Apple authentication method");
    });
    return nullptr;
}

napi_value AppleAuthenticationEvents(napi_env env, napi_callback_info info) {
    using namespace sveltynx::desktop;
    size_t count = 1;
    napi_value args[1];
    napi_valuetype type;
    if (napi_get_cb_info(env, info, &count, args, nullptr, nullptr) != napi_ok || count != 1 ||
        napi_typeof(env, args[0], &type) != napi_ok || (type != napi_null && type != napi_function)) {
        napi_throw_type_error(env, nullptr, "Expected an Apple authentication event callback or null");
        return nullptr;
    }
    napi_threadsafe_function events = nullptr;
    if (type == napi_function && !ReadReply(env, args[0], "Sveltynx Apple authentication events", events)) {
        return nullptr;
    }
    dispatch_async(dispatch_get_main_queue(), ^{
        NSNotificationCenter* center = NSNotificationCenter.defaultCenter;
        if (revokedObserver) [center removeObserver:revokedObserver];
        revokedObserver = nil;
        if (revokedEvents) napi_release_threadsafe_function(revokedEvents, napi_tsfn_abort);
        revokedEvents = events;
        if (!events) return;
        revokedObserver = [center addObserverForName:ASAuthorizationAppleIDProviderCredentialRevokedNotification
                                              object:nil
                                               queue:NSOperationQueue.mainQueue
                                          usingBlock:^(NSNotification*) { EmitRevoked(); }];
    });
    return nullptr;
}
