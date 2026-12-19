#pragma once

#import <Foundation/Foundation.h>

namespace sveltynx::desktop {
inline NSString* BarcodeName(NSString* type, NSString* __strong& text, NSSet* wanted) {
    if (!type || !text) return nil;
    if ([type isEqualToString:@"ean13"] && text.length == 13 && [text hasPrefix:@"0"] &&
        [wanted containsObject:@"upc_a"]) {
        text = [text substringFromIndex:1];
        type = @"upc_a";
    }
    if (![wanted containsObject:type] || ([type isEqualToString:@"itf14"] && text.length != 14)) return nil;
    return type;
}
}  // namespace sveltynx::desktop
