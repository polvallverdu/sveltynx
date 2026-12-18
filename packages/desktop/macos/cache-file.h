#pragma once

#import <Foundation/Foundation.h>

namespace sveltynx::desktop {
inline NSURL* NewCacheFile(NSURL* cache, NSString* directory, NSString* extension) {
    if (!cache.isFileURL ||
        [NSFileManager.defaultManager destinationOfSymbolicLinkAtPath:cache.path error:nullptr]) return nil;
    NSURL* folder = [cache URLByAppendingPathComponent:directory isDirectory:YES];
    if (![NSFileManager.defaultManager createDirectoryAtURL:folder
        withIntermediateDirectories:YES attributes:nil error:nullptr]) return nil;
    NSDictionary* info = [folder resourceValuesForKeys:
        @[NSURLIsDirectoryKey, NSURLIsSymbolicLinkKey] error:nullptr];
    if (![info[NSURLIsDirectoryKey] boolValue] || [info[NSURLIsSymbolicLinkKey] boolValue]) return nil;
    return [folder URLByAppendingPathComponent:
        [NSUUID.UUID.UUIDString stringByAppendingPathExtension:extension]];
}
}
