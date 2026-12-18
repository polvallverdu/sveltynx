#import <ContactsUI/ContactsUI.h>

#include "contacts-model.h"
#include "contacts-picker.h"
#include "window-request.h"

@interface SveltynxContactPicker : NSObject <CNContactPickerDelegate>
@property(nonatomic) CNContactPicker* picker;
@property(nonatomic) NSURL* cache;
@property(nonatomic) id observer;
@property(nonatomic) napi_threadsafe_function reply;
- (void)finish:(CNContact*)contact;
@end

namespace {
SveltynxContactPicker* active;
}

@implementation SveltynxContactPicker
- (void)finish:(CNContact*)contact {
    if (!self.reply) return;
    napi_threadsafe_function reply = self.reply;
    self.reply = nullptr;
    [NSNotificationCenter.defaultCenter removeObserver:self.observer];
    self.observer = nil;
    self.picker.delegate = nil;
    [self.picker close];
    id value = contact ? sveltynx::desktop::contacts::Serialize(contact, nil, self.cache) : NSNull.null;
    active = nil;
    sveltynx::desktop::FinishJSON(reply, @{@"value": value});
}

- (void)contactPicker:(CNContactPicker*)picker didSelectContact:(CNContact*)contact {
    [self finish:contact];
}

- (void)contactPickerDidClose:(CNContactPicker*)picker {
    [self finish:nil];
}
@end

void ShowContactPicker(NSView* view, NSURL* cache, napi_threadsafe_function callback) {
    if (!view.window || !view.window.visible || view.window.attachedSheet || active) {
        sveltynx::desktop::FinishJSON(callback, @{@"error": @{
            @"code": @"ERR_CONTACTS_DIALOG", @"message": @"The window cannot present a contact picker right now",
        }});
        return;
    }
    SveltynxContactPicker* session = [SveltynxContactPicker new];
    session.reply = callback;
    session.cache = cache;
    session.picker = [CNContactPicker new];
    session.picker.displayedKeys = @[];
    session.picker.delegate = session;
    __weak SveltynxContactPicker* weakSession = session;
    session.observer = [NSNotificationCenter.defaultCenter addObserverForName:NSWindowWillCloseNotification
        object:view.window queue:nil usingBlock:^(NSNotification*) { [weakSession finish:nil]; }];
    active = session;
    NSRect anchor = NSMakeRect(NSMidX(view.bounds), NSMidY(view.bounds), 1, 1);
    [session.picker showRelativeToRect:anchor ofView:view preferredEdge:NSMaxYEdge];
}
