#include "video-picture-in-picture.h"

@implementation SveltynxPictureInPicture {
    AVPictureInPictureController* _controller;
    AVPlayerLayer* _source;
    SveltynxPictureInPictureReply _pending;
    BOOL _observing;
    BOOL _starting;
    NSUInteger _operation;
}

- (void)start:(AVPlayer*)player from:(NSView*)surface gravity:(AVLayerVideoGravity)gravity
        reply:(SveltynxPictureInPictureReply)reply {
    if (!AVPictureInPictureController.isPictureInPictureSupported) {
        reply(@"ERR_PIP_UNSUPPORTED", @"Picture in picture is unavailable on this Mac");
        return;
    }
    if (_pending) {
        reply(@"ERR_PIP_BUSY", @"A picture-in-picture transition is already in progress");
        return;
    }
    if (_controller.isPictureInPictureActive) {
        reply(nil, nil);
        return;
    }
    if (!player.currentItem || !surface.window || NSIsEmptyRect(surface.bounds)) {
        reply(@"ERR_PIP_NOT_READY", @"Picture in picture needs a visible video");
        return;
    }

    surface.wantsLayer = YES;
    _source = [AVPlayerLayer playerLayerWithPlayer:player];
    _source.videoGravity = gravity;
    _source.frame = surface.bounds;
    _source.autoresizingMask = kCALayerWidthSizable | kCALayerHeightSizable;
    [surface.layer insertSublayer:_source atIndex:0];
    _controller = [[AVPictureInPictureController alloc] initWithPlayerLayer:_source];
    if (!_controller) {
        [self clear];
        reply(@"ERR_PIP_UNSUPPORTED", @"Could not create a picture-in-picture controller");
        return;
    }
    _controller.delegate = self;
    _pending = [reply copy];
    _starting = YES;
    [_controller addObserver:self forKeyPath:@"pictureInPicturePossible" options:NSKeyValueObservingOptionNew context:nullptr];
    _observing = YES;
    [self startWhenPossible];
    [self watchdog:@"The video did not become available for picture in picture"];
}

- (void)startWhenPossible {
    if (!_starting || !_controller.isPictureInPicturePossible) return;
    _starting = NO;
    [_controller startPictureInPicture];
}

- (void)observeValueForKeyPath:(NSString*)path ofObject:(id)object
                        change:(NSDictionary*)change context:(void*)context {
    dispatch_async(dispatch_get_main_queue(), ^{ [self startWhenPossible]; });
}

- (void)stop:(SveltynxPictureInPictureReply)reply {
    if (_pending) {
        reply(@"ERR_PIP_BUSY", @"A picture-in-picture transition is already in progress");
        return;
    }
    if (!_controller.isPictureInPictureActive) {
        reply(nil, nil);
        return;
    }
    _pending = [reply copy];
    [_controller stopPictureInPicture];
    [self watchdog:@"The picture-in-picture window did not close"];
}

- (void)watchdog:(NSString*)message {
    const NSUInteger operation = ++_operation;
    __weak SveltynxPictureInPicture* watching = self;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 5 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        SveltynxPictureInPicture* picture = watching;
        if (picture && picture->_pending && operation == picture->_operation) {
            [picture finish:@"ERR_PIP_TIMEOUT" message:message];
            if (!picture->_controller.isPictureInPictureActive) [picture clear];
        }
    });
}

- (void)finish:(NSString*)code message:(NSString*)message {
    SveltynxPictureInPictureReply reply = _pending;
    _pending = nil;
    _operation++;
    if (reply) reply(code, message);
}

- (void)clear {
    if (_observing) [_controller removeObserver:self forKeyPath:@"pictureInPicturePossible"];
    _observing = NO;
    _starting = NO;
    _controller.delegate = nil;
    _controller = nil;
    [_source removeFromSuperlayer];
    _source = nil;
}

- (void)pictureInPictureControllerDidStartPictureInPicture:(AVPictureInPictureController*)controller {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (_controller != controller) return;
        if (self.didChange) self.didChange(YES);
        [self finish:nil message:nil];
    });
}

- (void)pictureInPictureController:(AVPictureInPictureController*)controller
        failedToStartPictureInPictureWithError:(NSError*)error {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (_controller != controller) return;
        [self finish:@"ERR_PIP_START_FAILED" message:error.localizedDescription];
        [self clear];
    });
}

- (void)pictureInPictureControllerDidStopPictureInPicture:(AVPictureInPictureController*)controller {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (_controller != controller) return;
        [self clear];
        if (self.didChange) self.didChange(NO);
        [self finish:nil message:nil];
    });
}

- (void)dispose {
    self.didChange = nil;
    _controller.delegate = nil;
    if (_controller.isPictureInPictureActive) [_controller stopPictureInPicture];
    [self finish:@"ERR_PIP_NOT_READY" message:@"The video view was removed"];
    [self clear];
}
@end
