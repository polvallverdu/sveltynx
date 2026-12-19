#pragma once

#import <AVFoundation/AVFoundation.h>

namespace sveltynx::desktop {
// Libraries contain Objective-C classes and stay loaded for the lifetime of the app.
NSDictionary<NSString*, NSString*>* LoadFrameProcessors(NSArray* libraries, NSString* __strong& error);
}

@interface SveltynxCameraFrames : NSObject <AVCaptureVideoDataOutputSampleBufferDelegate>
@property(nonatomic, readonly) dispatch_queue_t queue;

- (instancetype)initWithClassName:(NSString*)name result:(void (^)(NSDictionary*))result;
- (BOOL)attachToSession:(AVCaptureSession*)session;
@end
