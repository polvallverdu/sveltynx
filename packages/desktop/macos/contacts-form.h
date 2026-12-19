#pragma once

#import <AppKit/AppKit.h>

namespace sveltynx::desktop::contacts {
using FormSaved = void (^)(NSString* error);
using FormSave = void (^)(NSDictionary* edits, FormSaved done);

bool ShowContactForm(NSWindow* parent, NSDictionary* contact, NSDictionary* options,
                     bool creating, FormSave save, void (^complete)(void));
}
