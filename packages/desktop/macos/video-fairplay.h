#pragma once

#import <AVFoundation/AVFoundation.h>

@interface SveltynxFairPlay : NSObject <AVContentKeySessionDelegate>
- (instancetype)initWithAsset:(AVURLAsset*)asset options:(NSDictionary*)options
                       failed:(void (^)(NSString*))failed;
- (void)dispose;
@end
