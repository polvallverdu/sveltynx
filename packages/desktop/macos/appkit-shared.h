#pragma once

// Targets implemented in controls.mm and appkit-controls.mm, shared by the other AppKit views.
#import <AppKit/AppKit.h>

#include <lynx/registration.h>
#include <lynx_native_view.h>
#include <string>

@interface SveltynxActionTarget : NSObject
@property(nonatomic, copy) void (^fired)(id sender);
- (void)fire:(id)sender;
@end

@interface SveltynxTextTarget : NSObject <NSTextFieldDelegate>
@property(nonatomic, copy) void (^changed)(NSString*);
@property(nonatomic, copy) void (^submitted)(void);
@end

namespace sveltynx::appkit {
inline NSString* Text(const lynx::pub::LynxValue& attrs, const char* key) {
    if (!attrs.HasProperty(key)) return nil;
    const std::string value = attrs.GetProperty(key).StdString();
    return [NSString stringWithUTF8String:value.c_str()] ?: @"";
}

inline id Json(NSString* json) {
    NSData* data = [json dataUsingEncoding:NSUTF8StringEncoding];
    return data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:nil] : nil;
}

inline NSString* String(id value) { return [value isKindOfClass:NSString.class] ? value : nil; }

inline NSImage* Symbol(id name, NSString* description) {
    return [name isKindOfClass:NSString.class] && [name length]
        ? [NSImage imageWithSystemSymbolName:name accessibilityDescription:description] : nil;
}

inline lynx::pub::LynxValue Detail(const char* key, NSString* value) {
    lynx::pub::LynxValue detail(lynx::pub::LynxValue::kCreateAsMapTag);
    detail.SetProperty(key, lynx::pub::LynxValue(value.UTF8String ?: ""));
    return detail;
}

inline lynx::pub::LynxValue Detail(const char* key, double value) {
    lynx::pub::LynxValue detail(lynx::pub::LynxValue::kCreateAsMapTag);
    detail.SetProperty(key, lynx::pub::LynxValue(value));
    return detail;
}

inline lynx::pub::LynxValue Detail(const char* key, bool value) {
    lynx::pub::LynxValue detail(lynx::pub::LynxValue::kCreateAsMapTag);
    detail.SetProperty(key, lynx::pub::LynxValue(value));
    return detail;
}
}  // namespace sveltynx::appkit
