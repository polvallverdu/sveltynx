#import <CoreVideo/CoreVideo.h>

#include <atomic>
#include <dlfcn.h>

#include "frame-processor.h"

@protocol SveltynxFrameProcessor
- (NSDictionary*)processFrame:(CMSampleBufferRef)frame;
@end

namespace {
Class ProcessorClass(NSString* name) {
    Class type = NSClassFromString(name);
    if (![type isSubclassOfClass:NSObject.class] ||
        ![type instancesRespondToSelector:@selector(processFrame:)]) return Nil;
    return type;
}
}

namespace sveltynx::desktop {
NSDictionary<NSString*, NSString*>* LoadFrameProcessors(NSArray* libraries, NSString* __strong& error) {
    if (![libraries isKindOfClass:NSArray.class]) {
        error = @"Expected a list of frame processor libraries";
        return nil;
    }
    NSMutableDictionary* result = [NSMutableDictionary dictionary];
    for (NSDictionary* entry in libraries) {
        if (![entry isKindOfClass:NSDictionary.class] ||
            ![entry[@"processors"] isKindOfClass:NSDictionary.class] ||
            ![entry[@"library"] isKindOfClass:NSString.class] || ![entry[@"library"] length]) {
            error = @"Expected a library path and frame processor classes";
            return nil;
        }
        NSString* library = entry[@"library"];
        if (!dlopen(library.fileSystemRepresentation, RTLD_NOW | RTLD_LOCAL)) {
            error = [NSString stringWithFormat:@"Could not load %@: %s", library, dlerror()];
            return nil;
        }
        NSDictionary* processors = entry[@"processors"];
        for (NSString* name in processors) {
            NSString* className = processors[name];
            if (![className isKindOfClass:NSString.class] || !ProcessorClass(className)) {
                error = [NSString stringWithFormat:@"%@ must implement processFrame: for %@", className, name];
                return nil;
            }
            result[name] = className;
        }
    }
    return result;
}
}

@implementation SveltynxCameraFrames {
    id<SveltynxFrameProcessor> _processor;
    void (^_result)(NSDictionary*);
    std::atomic_bool _delivering;
}

- (instancetype)initWithClassName:(NSString*)name result:(void (^)(NSDictionary*))result {
    self = [super init];
    if (!self) return nil;
    _processor = [[ProcessorClass(name) alloc] init];
    if (!_processor) return nil;
    _result = [result copy];
    _queue = dispatch_queue_create("dev.sveltynx.camera.frames", DISPATCH_QUEUE_SERIAL);
    _delivering.store(false);
    return self;
}

- (BOOL)attachToSession:(AVCaptureSession*)session {
    AVCaptureVideoDataOutput* output = [AVCaptureVideoDataOutput new];
    if (![session canAddOutput:output]) return NO;
    [session addOutput:output];
    output.alwaysDiscardsLateVideoFrames = YES;
    NSArray* formats = output.availableVideoCVPixelFormatTypes;
    for (NSNumber* format in @[@(kCVPixelFormatType_420YpCbCr8BiPlanarFullRange),
                               @(kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange)]) {
        if ([formats containsObject:format]) {
            output.videoSettings = @{(__bridge NSString*)kCVPixelBufferPixelFormatTypeKey: format};
            break;
        }
    }
    [output setSampleBufferDelegate:self queue:_queue];
    return YES;
}

- (void)captureOutput:(AVCaptureOutput*)output didOutputSampleBuffer:(CMSampleBufferRef)frame
       fromConnection:(AVCaptureConnection*)connection {
    @autoreleasepool {
        NSDictionary* result = [_processor processFrame:frame];
        if (![result isKindOfClass:NSDictionary.class] || _delivering.load() ||
            ![NSJSONSerialization isValidJSONObject:result]) return;
        NSData* encoded = [NSJSONSerialization dataWithJSONObject:result options:0 error:nullptr];
        if (!encoded) return;
        NSDictionary* snapshot = [NSJSONSerialization JSONObjectWithData:encoded options:0 error:nullptr];
        if (!snapshot) return;
        _delivering.store(true);
        dispatch_async(dispatch_get_main_queue(), ^{
            self->_result(snapshot);
            self->_delivering.store(false);
        });
    }
}
@end
