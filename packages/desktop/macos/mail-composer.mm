#include "window-request.h"

namespace {
using sveltynx::desktop::FinishJSON;
using sveltynx::desktop::StringOption;

NSURL* MailScheme() { return [NSURL URLWithString:@"mailto:"]; }

NSArray* ClientList() {
    NSWorkspace* workspace = NSWorkspace.sharedWorkspace;
    NSArray<NSURL*>* urls;
    if (@available(macOS 12.0, *)) urls = [workspace URLsForApplicationsToOpenURL:MailScheme()];
    else {
        NSURL* preferred = [workspace URLForApplicationToOpenURL:MailScheme()];
        urls = preferred ? @[preferred] : @[];
    }
    NSMutableArray* clients = [NSMutableArray array];
    for (NSURL* url in urls) {
        NSBundle* bundle = [NSBundle bundleWithURL:url];
        NSString* label = [bundle objectForInfoDictionaryKey:@"CFBundleDisplayName"] ?:
            [bundle objectForInfoDictionaryKey:@"CFBundleName"] ?: url.URLByDeletingPathExtension.lastPathComponent;
        if (!label.length || !bundle.bundleIdentifier.length) continue;
        [clients addObject:@{@"label": label, @"bundleIdentifier": bundle.bundleIdentifier}];
    }
    return clients;
}

NSArray<NSString*>* Strings(NSDictionary* options, NSString* name) {
    id value = options[name];
    if (!value || value == NSNull.null) return @[];
    if (![value isKindOfClass:NSArray.class]) return nil;
    for (id entry in (NSArray*)value) if (![entry isKindOfClass:NSString.class]) return nil;
    return value;
}

bool SafeHeader(NSString* text) {
    return !text || [text rangeOfCharacterFromSet:NSCharacterSet.controlCharacterSet].location == NSNotFound;
}

NSURL* DraftURL(NSArray<NSString*>* to, NSArray<NSString*>* cc, NSArray<NSString*>* bcc, NSString* subject, NSString* body) {
    NSMutableCharacterSet* addressCharacters = [NSCharacterSet.alphanumericCharacterSet mutableCopy];
    [addressCharacters addCharactersInString:@"-._~@"];
    NSMutableArray* recipients = [NSMutableArray array];
    for (NSString* address in to) [recipients addObject:[address stringByAddingPercentEncodingWithAllowedCharacters:addressCharacters]];
    NSURLComponents* components = [NSURLComponents new];
    components.scheme = @"mailto";
    components.percentEncodedPath = [recipients componentsJoinedByString:@","];
    NSCharacterSet* unreserved = [NSCharacterSet characterSetWithCharactersInString:
        @"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~"];
    NSMutableArray* fields = [NSMutableArray array];
    if (cc.count) [fields addObject:@[@"cc", [cc componentsJoinedByString:@","]]];
    if (bcc.count) [fields addObject:@[@"bcc", [bcc componentsJoinedByString:@","]]];
    if (subject) [fields addObject:@[@"subject", subject]];
    if (body) [fields addObject:@[@"body", body]];
    NSMutableArray* query = [NSMutableArray array];
    for (NSArray<NSString*>* field in fields) {
        NSString* value = [field[1] stringByAddingPercentEncodingWithAllowedCharacters:unreserved];
        [query addObject:[NSString stringWithFormat:@"%@=%@", field[0], value]];
    }
    if (query.count) components.percentEncodedQuery = [query componentsJoinedByString:@"&"];
    return components.URL;
}

void Fail(napi_threadsafe_function callback, NSString* code, NSString* message) {
    FinishJSON(callback, @{@"error": @{@"code": code, @"message": message}});
}

void Finish(napi_threadsafe_function callback, NSString* status) {
    FinishJSON(callback, @{@"value": @{@"status": status}});
}
}  // namespace

@interface SveltynxMailSession : NSObject <NSSharingServiceDelegate>
@property(nonatomic) napi_threadsafe_function callback;
@property(nonatomic) NSSharingService* service;
@property(nonatomic) id closing;
@property(nonatomic, weak) NSWindow* window;
- (void)finish:(NSString*)status error:(NSError*)error;
@end

namespace {
SveltynxMailSession* active;
}

@implementation SveltynxMailSession
- (void)finish:(NSString*)status error:(NSError*)error {
    auto reply = self.callback;
    if (!reply) return;
    self.callback = nullptr;
    self.service.delegate = nil;
    if (self.closing) [NSNotificationCenter.defaultCenter removeObserver:self.closing];
    active = nil;
    if (error) Fail(reply, @"ERR_MAIL_COMPOSE", error.localizedDescription);
    else Finish(reply, status);
}

- (NSWindow*)sharingService:(NSSharingService*)service sourceWindowForShareItems:(NSArray*)items
         sharingContentScope:(NSSharingContentScope*)scope {
    return self.window;
}

- (void)sharingService:(NSSharingService*)service didShareItems:(NSArray*)items {
    [self finish:@"undetermined" error:nil];
}

- (void)sharingService:(NSSharingService*)service didFailToShareItems:(NSArray*)items error:(NSError*)error {
    bool cancelled = [error.domain isEqualToString:NSCocoaErrorDomain] && error.code == NSUserCancelledError;
    [self finish:@"cancelled" error:cancelled ? nil : error];
}
@end

namespace {
SveltynxMailSession* Start(NSWindow* window, napi_threadsafe_function callback) {
    SveltynxMailSession* session = [SveltynxMailSession new];
    active = session;
    session.callback = callback;
    session.window = window;
    __weak SveltynxMailSession* pending = session;
    session.closing = [NSNotificationCenter.defaultCenter addObserverForName:NSWindowWillCloseNotification object:window
        queue:nil usingBlock:^(NSNotification*) {
            [pending finish:@"cancelled" error:nil];
        }];
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 30 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        [pending finish:@"undetermined" error:nil];
    });
    return session;
}

void Compose(NSWindow* window, NSDictionary* options, napi_threadsafe_function callback) {
    if (!window) { Fail(callback, @"ERR_MAIL_UNAVAILABLE", @"The app window is closed"); return; }
    if (active) { Fail(callback, @"ERR_MAIL_IN_PROGRESS", @"A mail composer is already opening"); return; }
    auto to = Strings(options, @"recipients");
    auto cc = Strings(options, @"ccRecipients");
    auto bcc = Strings(options, @"bccRecipients");
    auto attachments = Strings(options, @"attachments");
    if (!to || !cc || !bcc || !attachments) {
        Fail(callback, @"ERR_INVALID_ARGUMENT", @"Expected recipient and attachment lists of strings");
        return;
    }
    NSString* subject = StringOption(options, @"subject");
    NSString* body = StringOption(options, @"body");
    bool safe = SafeHeader(subject);
    for (NSArray* list in @[to, cc, bcc]) {
        for (NSString* address in list) if (!SafeHeader(address)) safe = false;
    }
    if (!safe) { Fail(callback, @"ERR_INVALID_ARGUMENT", @"Mail addresses and subject must fit on one line"); return; }
    bool html = [options[@"isHtml"] isKindOfClass:NSNumber.class] && [options[@"isHtml"] boolValue];
    if (!attachments.count && !html) {
        NSURL* url = DraftURL(to, cc, bcc, subject, body);
        if (!url || ![NSWorkspace.sharedWorkspace URLForApplicationToOpenURL:url]) {
            Fail(callback, @"ERR_MAIL_UNAVAILABLE", @"There is no default email application");
            return;
        }
        __weak SveltynxMailSession* session = Start(window, callback);
        [NSWorkspace.sharedWorkspace openURL:url configuration:NSWorkspaceOpenConfiguration.configuration
            completionHandler:^(NSRunningApplication*, NSError* error) {
                dispatch_async(dispatch_get_main_queue(), ^{ [session finish:@"undetermined" error:error]; });
            }];
        return;
    }
    if (cc.count || bcc.count) {
        Fail(callback, @"ERR_MAIL_UNAVAILABLE", @"The macOS compose service does not support CC or BCC on rich drafts");
        return;
    }
    NSMutableArray* items = [NSMutableArray array];
    if (html && body.length) {
        NSData* data = [body dataUsingEncoding:NSUTF8StringEncoding];
        NSError* error = nil;
        NSDictionary* format = @{NSDocumentTypeDocumentAttribute: NSHTMLTextDocumentType,
            NSCharacterEncodingDocumentAttribute: @(NSUTF8StringEncoding)};
        NSAttributedString* formatted = [[NSAttributedString alloc] initWithData:data options:format documentAttributes:nil error:&error];
        if (!formatted) { Fail(callback, @"ERR_MAIL_COMPOSE", error.localizedDescription ?: @"The HTML body could not be converted"); return; }
        [items addObject:formatted];
    } else if (body.length) [items addObject:body];
    for (NSString* file in attachments) [items addObject:[NSURL fileURLWithPath:file isDirectory:NO]];
    if (!items.count) [items addObject:@""];
    NSSharingService* service = [NSSharingService sharingServiceNamed:NSSharingServiceNameComposeEmail];
    if (!service || ![service canPerformWithItems:items]) {
        Fail(callback, @"ERR_MAIL_UNAVAILABLE", @"There is no macOS service that can open the rich email draft");
        return;
    }
    SveltynxMailSession* session = Start(window, callback);
    session.service = service;
    service.delegate = session;
    service.recipients = to;
    service.subject = subject;
    [service performWithItems:items];
}
}  // namespace

napi_value MailClients(napi_env env, napi_callback_info) {
    NSData* data = [NSJSONSerialization dataWithJSONObject:ClientList() options:0 error:nil];
    napi_value value;
    if (!data) napi_create_string_utf8(env, "[]", 2, &value);
    else napi_create_string_utf8(env, (const char*)data.bytes, data.length, &value);
    return value;
}

napi_value MailRequest(napi_env env, napi_callback_info info) {
    NSView* view;
    NSDictionary* request;
    napi_threadsafe_function callback;
    if (!sveltynx::desktop::ReadWindowRequest(env, info, "Sveltynx Mail Composer", view, request, callback)) return nullptr;
    dispatch_async(dispatch_get_main_queue(), ^{
        NSString* method = StringOption(request, @"method");
        if ([method isEqual:@"isAvailable"]) {
            BOOL available = [NSWorkspace.sharedWorkspace URLForApplicationToOpenURL:MailScheme()] != nil;
            FinishJSON(callback, @{@"value": @(available)});
        } else if ([method isEqual:@"composeAsync"] && [request[@"options"] isKindOfClass:NSDictionary.class]) {
            Compose(view.window, request[@"options"], callback);
        } else Fail(callback, @"ERR_INVALID_ARGUMENT", @"Expected a macOS mail composer request");
    });
    return nullptr;
}
