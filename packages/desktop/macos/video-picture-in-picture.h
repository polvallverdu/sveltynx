#pragma once

#import <AVKit/AVKit.h>

using SveltynxPictureInPictureReply = void (^)(NSString* code, NSString* message);

@interface SveltynxPictureInPicture : NSObject <AVPictureInPictureControllerDelegate>
@property(nonatomic, copy) void (^didChange)(BOOL active);

- (void)start:(AVPlayer*)player from:(NSView*)surface gravity:(AVLayerVideoGravity)gravity
        reply:(SveltynxPictureInPictureReply)reply;
- (void)stop:(SveltynxPictureInPictureReply)reply;
- (void)dispose;
@end
