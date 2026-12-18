#import <AuthenticationServices/AuthenticationServices.h>
#import <WebKit/WebKit.h>

#include "window-request.h"

using sveltynx::desktop::Finish;
using sveltynx::desktop::FinishJSON;
using sveltynx::desktop::StringOption;

@interface SveltynxBrowser : NSObject <ASWebAuthenticationPresentationContextProviding, WKNavigationDelegate, WKUIDelegate>
@property(nonatomic, weak) NSWindow* parent;
@property(nonatomic) NSWindow* sheet;
@property(nonatomic) WKWebView* webView;
@property(nonatomic) NSTextField* originLabel;
@property(nonatomic) ASWebAuthenticationSession* auth;
@property(nonatomic) napi_threadsafe_function callback;
- (void)open:(NSURL*)url options:(NSDictionary*)options;
- (void)signIn:(NSURL*)url redirect:(NSURL*)redirect scheme:(NSString*)scheme options:(NSDictionary*)options;
- (void)complete:(NSString*)type url:(NSURL*)url;
- (void)dismiss;
@end

namespace {
SveltynxBrowser* active;

bool IsWebURL(NSURL* url) {
    NSString* scheme = url.scheme.lowercaseString;
    return url.host.length && !url.user && !url.password &&
        ([scheme isEqualToString:@"http"] || [scheme isEqualToString:@"https"]);
}

bool SamePart(NSString* a, NSString* b) { return [(a ?: @"") isEqualToString:(b ?: @"")]; }

NSString* WebOrigin(NSURL* url) {
    NSString* port = url.port ? [NSString stringWithFormat:@":%@", url.port] : @"";
    return [NSString stringWithFormat:@"%@://%@%@", url.scheme, url.host, port];
}

bool IsExpectedCallback(NSURL* url, NSURL* redirect) {
    return SamePart(url.scheme.lowercaseString, redirect.scheme.lowercaseString) &&
        SamePart(url.host.lowercaseString, redirect.host.lowercaseString) &&
        SamePart(url.path, redirect.path) &&
        SamePart(url.port.stringValue, redirect.port.stringValue) &&
        !url.user && !url.password;
}
}  // namespace

@implementation SveltynxBrowser
- (ASPresentationAnchor)presentationAnchorForWebAuthenticationSession:(ASWebAuthenticationSession*)session {
    return self.parent;
}

- (void)fail:(NSString*)message {
    if (!self.callback) return;
    napi_threadsafe_function callback = self.callback;
    self.callback = nullptr;
    if (active == self) active = nil;
    Finish(callback, message, true);
}

- (void)complete:(NSString*)type url:(NSURL*)url {
    if (!self.callback) return;
    napi_threadsafe_function callback = self.callback;
    self.callback = nullptr;
    if (active == self) active = nil;
    if (url) FinishJSON(callback, @{@"type": type, @"url": url.absoluteString});
    else FinishJSON(callback, @{@"type": type});
}

- (void)dismiss {
    if (self.sheet) {
        [self.parent endSheet:self.sheet returnCode:NSModalResponseAbort];
        return;
    }
    ASWebAuthenticationSession* auth = self.auth;
    self.auth = nil;
    [self complete:@"dismiss" url:nil];
    [auth cancel];
}

- (void)closeBrowser:(id)sender {
    [self.parent endSheet:self.sheet returnCode:NSModalResponseCancel];
}

- (void)open:(NSURL*)url options:(NSDictionary*)options {
    NSRect size = NSMakeRect(0, 0, 820, 570);
    NSWindow* sheet = [[NSWindow alloc] initWithContentRect:size styleMask:NSWindowStyleMaskTitled
                                                  backing:NSBackingStoreBuffered defer:NO];
    sheet.title = @"Browser";
    WKWebViewConfiguration* configuration = [WKWebViewConfiguration new];
    configuration.websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore;
    WKWebView* web = [[WKWebView alloc] initWithFrame:NSMakeRect(0, 44, 820, 526)
                                      configuration:configuration];
    web.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    web.allowsBackForwardNavigationGestures = YES;
    web.navigationDelegate = self;
    web.UIDelegate = self;
    [sheet.contentView addSubview:web];
    NSString* style = StringOption(options, @"dismissButtonStyle");
    NSString* title = [style isEqualToString:@"close"] ? @"Close"
        : [style isEqualToString:@"cancel"] ? @"Cancel" : @"Done";
    NSButton* close = [NSButton buttonWithTitle:title target:self action:@selector(closeBrowser:)];
    close.frame = NSMakeRect(728, 9, 76, 28);
    close.autoresizingMask = NSViewMinXMargin | NSViewMaxYMargin;
    close.keyEquivalent = @"\033";
    [sheet.contentView addSubview:close];
    NSTextField* origin = [NSTextField labelWithString:WebOrigin(url)];
    origin.frame = NSMakeRect(16, 12, 696, 20);
    origin.autoresizingMask = NSViewWidthSizable | NSViewMaxYMargin;
    origin.lineBreakMode = NSLineBreakByTruncatingMiddle;
    [origin setAccessibilityLabel:@"Web address"];
    [sheet.contentView addSubview:origin];

    self.sheet = sheet;
    self.webView = web;
    self.originLabel = origin;
    [self.parent beginSheet:sheet completionHandler:^(NSModalResponse response) {
        self.webView.navigationDelegate = nil;
        self.webView.UIDelegate = nil;
        [self.webView stopLoading];
        self.webView = nil;
        self.originLabel = nil;
        self.sheet = nil;
        [self complete:response == NSModalResponseAbort ? @"dismiss" : @"cancel" url:nil];
    }];
    [web loadRequest:[NSURLRequest requestWithURL:url]];
}

- (void)webView:(WKWebView*)view didCommitNavigation:(WKNavigation*)navigation {
    if (IsWebURL(view.URL)) self.originLabel.stringValue = WebOrigin(view.URL);
}

- (void)webView:(WKWebView*)view decidePolicyForNavigationAction:(WKNavigationAction*)action
    decisionHandler:(void (^)(WKNavigationActionPolicy))decide {
    decide(IsWebURL(action.request.URL) ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}

- (WKWebView*)webView:(WKWebView*)view createWebViewWithConfiguration:(WKWebViewConfiguration*)configuration
    forNavigationAction:(WKNavigationAction*)action windowFeatures:(WKWindowFeatures*)features {
    if (!action.targetFrame && IsWebURL(action.request.URL)) [view loadRequest:action.request];
    return nil;
}

- (void)signIn:(NSURL*)url redirect:(NSURL*)redirect scheme:(NSString*)scheme options:(NSDictionary*)options {
    scheme = (redirect ? redirect.scheme : scheme).lowercaseString;
    BOOL https = [scheme isEqualToString:@"https"];
    BOOL hasHeaders = [options[@"additionalHeaderFields"] isKindOfClass:NSDictionary.class];
    if (!scheme.length || [scheme isEqualToString:@"http"] ||
        (https && (!redirect.host.length || redirect.port)) || redirect.user || redirect.password) {
        [self fail:@"Expected a custom scheme or HTTPS redirect URL"];
        return;
    }

    __weak SveltynxBrowser* weakSelf = self;
    ASWebAuthenticationSessionCompletionHandler done = ^(NSURL* callback, NSError* error) {
        dispatch_async(dispatch_get_main_queue(), ^{
            SveltynxBrowser* browser = weakSelf;
            if (!browser) return;
            browser.auth = nil;
            if (callback && (redirect ? IsExpectedCallback(callback, redirect)
                                      : SamePart(callback.scheme.lowercaseString, scheme))) {
                [browser complete:@"success" url:callback];
            } else if ([error.domain isEqualToString:ASWebAuthenticationSessionErrorDomain] &&
                       error.code == ASWebAuthenticationSessionErrorCodeCanceledLogin) {
                [browser complete:@"cancel" url:nil];
            } else {
                [browser fail:callback ? @"The sign-in redirect did not match" : @"Could not complete sign-in"];
            }
        });
    };

    ASWebAuthenticationSession* login;
    if (@available(macOS 14.4, *)) {
        ASWebAuthenticationSessionCallback* expected = https
            ? [ASWebAuthenticationSessionCallback callbackWithHTTPSHost:redirect.host path:redirect.path ?: @""]
            : [ASWebAuthenticationSessionCallback callbackWithCustomScheme:scheme];
        login = [[ASWebAuthenticationSession alloc] initWithURL:url callback:expected completionHandler:done];
        if (hasHeaders) {
            NSDictionary* headers = options[@"additionalHeaderFields"];
            for (id key in headers) {
                if (![headers[key] isKindOfClass:NSString.class]) {
                    [self fail:@"Sign-in headers must have string values"];
                    return;
                }
            }
            login.additionalHeaderFields = headers;
        }
    } else {
        if (https || hasHeaders) {
            [self fail:@"HTTPS callbacks and additional headers require macOS 14.4"];
            return;
        }
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
        login = [[ASWebAuthenticationSession alloc] initWithURL:url callbackURLScheme:scheme completionHandler:done];
#pragma clang diagnostic pop
    }
    login.presentationContextProvider = self;
    login.prefersEphemeralWebBrowserSession = [options[@"preferEphemeralSession"] isEqual:@YES];
    self.auth = login;
    if (![login start]) {
        self.auth = nil;
        [self fail:@"Could not start sign-in"];
    }
}
@end

napi_value OpenBrowserWindow(napi_env env, napi_callback_info info) {
    NSView* view;
    NSDictionary* options;
    napi_threadsafe_function callback;
    if (!sveltynx::desktop::ReadWindowRequest(env, info, "Sveltynx browser", view, options, callback)) {
        return nullptr;
    }
    dispatch_async(dispatch_get_main_queue(), ^{
        if (active) {
            FinishJSON(callback, @{@"type": @"locked"});
            return;
        }
        NSWindow* parent = view.window;
        NSString* value = StringOption(options, @"url");
        NSURL* url = value ? [NSURL URLWithString:value] : nil;
        if (!parent || !IsWebURL(url)) {
            Finish(callback, @"Expected a window and an HTTP or HTTPS URL", true);
            return;
        }
        SveltynxBrowser* browser = [SveltynxBrowser new];
        browser.parent = parent;
        browser.callback = callback;
        active = browser;
        NSDictionary* settings = [options[@"options"] isKindOfClass:NSDictionary.class]
            ? options[@"options"] : @{};
        if ([options[@"auth"] isEqual:@YES]) {
            NSString* destination = StringOption(options, @"redirect");
            NSURL* redirect = destination ? [NSURL URLWithString:destination] : nil;
            if (destination && !redirect) {
                [browser fail:@"Expected a valid redirect URL"];
                return;
            }
            [browser signIn:url redirect:redirect scheme:StringOption(options, @"scheme") options:settings];
        } else {
            [browser open:url options:settings];
        }
    });
    napi_value result;
    napi_get_undefined(env, &result);
    return result;
}

napi_value CloseBrowserWindow(napi_env env, napi_callback_info info) {
    napi_value arg;
    size_t argc = 1;
    bool auth;
    if (napi_get_cb_info(env, info, &argc, &arg, nullptr, nullptr) != napi_ok || argc != 1 ||
        napi_get_value_bool(env, arg, &auth) != napi_ok) {
        napi_throw_type_error(env, nullptr, "Expected whether to close a sign-in session");
        return nullptr;
    }
    dispatch_async(dispatch_get_main_queue(), ^{
        if ((auth && active.auth) || (!auth && active.sheet)) [active dismiss];
    });
    napi_value result;
    napi_get_undefined(env, &result);
    return result;
}
