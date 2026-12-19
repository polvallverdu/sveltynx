#import <AppKit/AppKit.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

#include <algorithm>
#include <cmath>

#include "window-request.h"

namespace {
using sveltynx::desktop::FinishJSON;
using sveltynx::desktop::StringOption;

NSDictionary* Failure(NSString* code, NSString* message) {
    return @{@"error": @{@"code": code, @"message": message}};
}

CGFloat Number(NSDictionary* options, NSString* key, CGFloat fallback) {
    id value = options[key];
    if (![value isKindOfClass:NSNumber.class]) return fallback;
    const double number = [value doubleValue];
    return std::isfinite(number) ? number : fallback;
}

NSRect Anchor(NSView* view, NSDictionary* options) {
    id value = options[@"anchor"];
    NSDictionary* fields = [value isKindOfClass:NSDictionary.class] ? value : @{};
    const NSRect bounds = view.bounds;
    const CGFloat width = std::max<CGFloat>(0, Number(fields, @"width", 0));
    const CGFloat height = std::max<CGFloat>(0, Number(fields, @"height", 0));
    const CGFloat x = NSMinX(bounds) + Number(fields, @"x", NSWidth(bounds) / 2);
    const CGFloat top = Number(fields, @"y", NSHeight(bounds) / 2);
    const CGFloat y = view.isFlipped ? NSMinY(bounds) + top : NSMaxY(bounds) - top - height;
    return NSMakeRect(std::clamp(x, NSMinX(bounds), NSMaxX(bounds)),
                      std::clamp(y, NSMinY(bounds), NSMaxY(bounds)),
                      std::min(width, NSWidth(bounds)), std::min(height, NSHeight(bounds)));
}

void Clean(NSURL* temporary) {
    if (!temporary) return;
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
        [NSFileManager.defaultManager removeItemAtURL:temporary error:nullptr];
    });
}

NSURL* ShareFile(NSString* path, NSDictionary* options, NSURL* __strong& temporary, NSError** error) {
    NSURL* url = [NSURL fileURLWithPath:path isDirectory:NO];
    NSString* uti = StringOption(options, @"UTI");
    NSString* mime = StringOption(options, @"mimeType");
    UTType* type = uti.length ? [UTType typeWithIdentifier:uti] : nil;
    if (!type && mime.length) type = [UTType typeWithMIMEType:mime];
    if (!type.preferredFilenameExtension.length) return url;

    UTType* original = url.pathExtension.length ? [UTType typeWithFilenameExtension:url.pathExtension] : nil;
    if ([original conformsToType:type]) return url;

    temporary = [NSFileManager.defaultManager.temporaryDirectory
        URLByAppendingPathComponent:NSUUID.UUID.UUIDString isDirectory:YES];
    if (![NSFileManager.defaultManager createDirectoryAtURL:temporary withIntermediateDirectories:NO
                                                attributes:nil error:error]) {
        temporary = nil;
        return nil;
    }
    NSString* filename = [url.lastPathComponent stringByAppendingPathExtension:type.preferredFilenameExtension];
    NSURL* copy = [temporary URLByAppendingPathComponent:filename isDirectory:NO];
    return [NSFileManager.defaultManager copyItemAtURL:url toURL:copy error:error] ? copy : nil;
}
}  // namespace

@interface SveltynxShareSession : NSObject <NSSharingServiceDelegate>
@property(nonatomic) napi_threadsafe_function callback;
@property(nonatomic, strong) NSMenu* menu;
@property(nonatomic, strong) NSSharingService* service;
@property(nonatomic, strong) id closing;
@property(nonatomic, weak) NSWindow* window;
@property(nonatomic, copy) NSString* subject;
@property(nonatomic, strong) NSURL* temporary;
- (void)finish:(NSDictionary*)result;
@end

namespace {
// Used only on the AppKit queue.
SveltynxShareSession* active;
}

@implementation SveltynxShareSession
- (void)finish:(NSDictionary*)result {
    if (!self.callback) return;
    const auto callback = self.callback;
    self.callback = nullptr;
    self.service.delegate = nil;
    [NSNotificationCenter.defaultCenter removeObserver:self.closing];
    Clean(self.temporary);
    FinishJSON(callback, result);
    active = nil;
}

- (void)choose:(NSMenuItem*)sender {
    self.service = sender.representedObject;
}

- (void)sharingService:(NSSharingService*)service willShareItems:(NSArray*)items {
    service.subject = self.subject;
}

- (NSWindow*)sharingService:(NSSharingService*)service sourceWindowForShareItems:(NSArray*)items
          sharingContentScope:(NSSharingContentScope*)scope {
    return self.window;
}

- (void)sharingService:(NSSharingService*)service didShareItems:(NSArray*)items {
    [self finish:@{@"done": @YES, @"activityType": service.title ?: NSNull.null}];
}

- (void)sharingService:(NSSharingService*)service didFailToShareItems:(NSArray*)items error:(NSError*)error {
    if ([error.domain isEqualToString:NSCocoaErrorDomain] && error.code == NSUserCancelledError) {
        [self finish:@{@"done": @NO, @"activityType": NSNull.null}];
    } else {
        [self finish:Failure(@"ERR_SHARING", error.localizedDescription ?: @"The share could not be completed")];
    }
}
@end

napi_value ShowSharing(napi_env env, napi_callback_info info) {
    NSView* view;
    NSDictionary* options;
    napi_threadsafe_function callback;
    if (!sveltynx::desktop::ReadWindowRequest(env, info, "Sveltynx sharing", view, options, callback)) {
        return nullptr;
    }

    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        NSMutableArray* items = [NSMutableArray array];
        NSString* message = StringOption(options, @"message");
        if (message.length) [items addObject:message];
        NSString* address = StringOption(options, @"url");
        if (address) {
            NSURL* url = [NSURL URLWithString:address];
            if (!url.scheme.length || url.isFileURL) {
                FinishJSON(callback, Failure(@"ERR_INVALID_URL", @"Expected an absolute URL"));
                return;
            }
            [items addObject:url];
        }

        NSURL* temporary = nil;
        NSString* path = StringOption(options, @"file");
        if (path) {
            NSError* error = nil;
            NSURL* file = ShareFile(path, options, temporary, &error);
            if (!file) {
                Clean(temporary);
                FinishJSON(callback, Failure(@"ERR_SHARING", error.localizedDescription ?: @"Could not prepare the file"));
                return;
            }
            [items addObject:file];
        }

        dispatch_async(dispatch_get_main_queue(), ^{
            NSWindow* window = view.window;
            if (!window.isVisible || active || !items.count) {
                Clean(temporary);
                if (active) FinishJSON(callback, Failure(@"ERR_SHARING_IN_PROGRESS", @"The share picker is already open"));
                else FinishJSON(callback, Failure(@"ERR_SHARING", @"A window and items are needed to share"));
                return;
            }

            SveltynxShareSession* session = [[SveltynxShareSession alloc] init];
            session.callback = callback;
            session.window = window;
            session.temporary = temporary;
            session.subject = StringOption(options, @"subject") ?: StringOption(options, @"title");
            session.menu = [[NSMenu alloc] initWithTitle:@"Share"];
            // The picker requires a mouse-down event. Enumerate the same system services so this
            // menu also works from an asynchronous Svelte handler or a keyboard action.
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
            NSArray<NSSharingService*>* services = [NSSharingService sharingServicesForItems:items];
#pragma clang diagnostic pop
            for (NSSharingService* service in services) {
                NSMenuItem* item = [[NSMenuItem alloc] initWithTitle:service.menuItemTitle ?: service.title
                                                           action:@selector(choose:) keyEquivalent:@""];
                item.target = session;
                item.representedObject = service;
                item.image = service.image;
                [session.menu addItem:item];
            }

            __weak SveltynxShareSession* observing = session;
            session.closing = [NSNotificationCenter.defaultCenter addObserverForName:NSWindowWillCloseNotification
                object:window queue:nil usingBlock:^(NSNotification*) {
                    SveltynxShareSession* closing = observing;
                    [closing.menu cancelTracking];
                    [closing finish:@{@"done": @NO, @"activityType": NSNull.null}];
                }];
            active = session;
            const NSRect anchor = Anchor(view, options);
            const NSPoint point = NSMakePoint(NSMinX(anchor), view.isFlipped ? NSMaxY(anchor) : NSMinY(anchor));
            if (services.count) [session.menu popUpMenuPositioningItem:nil atLocation:point inView:view];
            session.menu = nil;
            if (!session.callback) return;
            if (!session.service) {
                [session finish:@{@"done": @NO, @"activityType": NSNull.null}];
                return;
            }
            session.service.subject = session.subject;
            session.service.delegate = session;
            [session.service performWithItems:items];
        });
    });
    return nullptr;
}
