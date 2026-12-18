#import <AVFoundation/AVFoundation.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <lynx/registration.h>

#include "overlay-view.h"

namespace {
using sveltynx::desktop::ControlView;
using sveltynx::desktop::OnMain;

AVCaptureDevice* FindCamera(NSString* facing) {
    const AVCaptureDevicePosition position = [facing isEqualToString:@"front"]
        ? AVCaptureDevicePositionFront : AVCaptureDevicePositionBack;
    auto discovery = [AVCaptureDeviceDiscoverySession discoverySessionWithDeviceTypes:
        @[AVCaptureDeviceTypeBuiltInWideAngleCamera] mediaType:AVMediaTypeVideo position:position];
    return discovery.devices.firstObject ?: [AVCaptureDevice defaultDeviceWithMediaType:AVMediaTypeVideo];
}

AVCaptureSessionPreset Preset(NSString* mode, NSString* quality) {
    if (![mode isEqualToString:@"video"]) return AVCaptureSessionPresetPhoto;
    if ([quality isEqualToString:@"480p"]) return AVCaptureSessionPreset640x480;
    if ([quality isEqualToString:@"720p"]) return AVCaptureSessionPreset1280x720;
    if ([quality isEqualToString:@"1080p"]) return AVCaptureSessionPreset1920x1080;
    if ([quality isEqualToString:@"2160p"]) return AVCaptureSessionPreset3840x2160;
    return AVCaptureSessionPresetHigh;
}

NSString* Text(const lynx::pub::LynxValue& attrs, const char* name) {
    const auto text = attrs.GetProperty(name).StdString();
    return [NSString stringWithUTF8String:text.c_str()] ?: @"";
}
}  // namespace

@interface SveltynxEmbeddedCamera : NSView
@property(nonatomic, copy) void (^ready)(void);
@property(nonatomic, copy) void (^failed)(NSString*);
@property(nonatomic, copy) NSString* facing;
@property(nonatomic, copy) NSString* mode;
@property(nonatomic, copy) NSString* quality;
@property(nonatomic) BOOL wantsPreview;
@property(nonatomic) BOOL visibleInLynx;
@property(nonatomic) BOOL torch;
@property(nonatomic) double zoom;
- (void)refresh:(BOOL)reconfigure;
- (void)applyLens;
- (void)focusAt:(NSPoint)point complete:(void (^)(BOOL))complete;
- (void)dispose;
@end

@implementation SveltynxEmbeddedCamera {
    dispatch_queue_t _captureQueue;
    AVCaptureSession* _session;
    AVCaptureDevice* _device;
    AVCaptureVideoPreviewLayer* _preview;
    NSArray* _windowObservers;
    id _runtimeError;
    BOOL _requested;
    BOOL _disposed;
    std::atomic_uint _generation;
}

- (instancetype)init {
    self = [super initWithFrame:NSZeroRect];
    if (self) {
        _generation.store(0);
        _captureQueue = dispatch_queue_create("dev.sveltynx.camera.preview", DISPATCH_QUEUE_SERIAL);
        self.wantsLayer = YES;
        self.layer.backgroundColor = NSColor.blackColor.CGColor;
        self.layer.masksToBounds = YES;
        self.wantsPreview = YES;
        self.facing = @"back";
        self.mode = @"picture";
        [self setAccessibilityElement:YES];
        [self setAccessibilityRole:NSAccessibilityImageRole];
        [self setAccessibilityLabel:@"Camera preview"];
    }
    return self;
}

- (BOOL)isFlipped { return YES; }
- (NSView*)hitTest:(NSPoint)point { return nil; }

- (void)layout {
    [super layout];
    _preview.bounds = self.bounds;
    _preview.position = NSMakePoint(NSMidX(self.bounds), NSMidY(self.bounds));
}

- (void)removeWindowObservers {
    for (id observer in _windowObservers) [NSNotificationCenter.defaultCenter removeObserver:observer];
    _windowObservers = nil;
}

- (void)viewDidMoveToWindow {
    [super viewDidMoveToWindow];
    [self removeWindowObservers];
    if (self.window && !_disposed) {
        NSMutableArray* observers = [NSMutableArray array];
        __weak SveltynxEmbeddedCamera* observing = self;
        for (NSNotificationName name in @[NSWindowDidChangeOcclusionStateNotification,
                                          NSWindowDidMiniaturizeNotification,
                                          NSWindowDidDeminiaturizeNotification,
                                          NSWindowWillCloseNotification]) {
            [observers addObject:[NSNotificationCenter.defaultCenter
                addObserverForName:name object:self.window queue:nil usingBlock:^(NSNotification* note) {
                    if ([note.name isEqualToString:NSWindowWillCloseNotification]) {
                        observing.visibleInLynx = NO;
                    }
                    [observing refresh:NO];
                }]];
        }
        _windowObservers = observers;
    }
    [self refresh:NO];
}

- (void)removePreview {
    if (_runtimeError) {
        [NSNotificationCenter.defaultCenter removeObserver:_runtimeError];
        _runtimeError = nil;
    }
    [_preview removeFromSuperlayer];
    _preview = nil;
}

// The session and device are owned by the capture queue.
- (void)stopSession {
    if (_device.hasTorch && _device.torchMode != AVCaptureTorchModeOff &&
        [_device lockForConfiguration:nullptr]) {
        _device.torchMode = AVCaptureTorchModeOff;
        [_device unlockForConfiguration];
    }
    [_session stopRunning];
    _session = nil;
    _device = nil;
}

- (void)applyTorch:(BOOL)torch {
    if (![_device lockForConfiguration:nullptr]) return;
    const AVCaptureTorchMode light = torch ? AVCaptureTorchModeOn : AVCaptureTorchModeOff;
    if ([_device isTorchModeSupported:light]) _device.torchMode = light;
    [_device unlockForConfiguration];
}

- (void)applyLens {
    const double zoom = std::isfinite(self.zoom) ? std::clamp(self.zoom, 0.0, 1.0) : 0;
    const double scale = 1 + 3 * zoom;
    [CATransaction begin];
    [CATransaction setDisableActions:YES];
    _preview.transform = CATransform3DMakeScale(scale, scale, 1);
    [CATransaction commit];
    const BOOL torch = self.torch;
    dispatch_async(_captureQueue, ^{ [self applyTorch:torch]; });
}

- (void)report:(NSString*)message generation:(unsigned)generation {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (self->_generation.load() == generation && self.failed) self.failed(message);
    });
}

- (void)refresh:(BOOL)reconfigure {
    NSWindow* window = self.window;
    const BOOL visible = !_disposed && self.wantsPreview && self.visibleInLynx &&
        window.isVisible && !window.miniaturized &&
        (window.occlusionState & NSWindowOcclusionStateVisible);
    if (_requested == visible && (!reconfigure || !visible)) return;
    _requested = visible;
    const unsigned generation = ++_generation;
    [self removePreview];
    NSString* facing = self.facing;
    AVCaptureSessionPreset preset = Preset(self.mode, self.quality);
    dispatch_async(_captureQueue, ^{
        [self stopSession];
        if (!visible || self->_generation.load() != generation) return;
        if ([AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeVideo] != AVAuthorizationStatusAuthorized) {
            [self report:@"Camera access is required. Use requestCameraPermissionsAsync first."
              generation:generation];
            return;
        }
        AVCaptureDevice* device = FindCamera(facing);
        if (!device) {
            [self report:@"No camera is available." generation:generation];
            return;
        }
        NSError* error;
        AVCaptureDeviceInput* source = [AVCaptureDeviceInput deviceInputWithDevice:device error:&error];
        AVCaptureSession* session = [[AVCaptureSession alloc] init];
        if (!source || ![session canAddInput:source]) {
            [self report:error.localizedDescription ?: @"The camera input could not be opened."
              generation:generation];
            return;
        }

        [session beginConfiguration];
        [session addInput:source];
        if ([session canSetSessionPreset:preset]) session.sessionPreset = preset;
        [session commitConfiguration];
        self->_session = session;
        self->_device = device;
        dispatch_async(dispatch_get_main_queue(), ^{
            if (self->_generation.load() != generation) return;
            self->_preview = [AVCaptureVideoPreviewLayer layerWithSession:session];
            self->_preview.videoGravity = AVLayerVideoGravityResizeAspectFill;
            self->_preview.frame = self.bounds;
            [self.layer addSublayer:self->_preview];
            [self applyLens];
            __weak SveltynxEmbeddedCamera* observing = self;
            self->_runtimeError = [NSNotificationCenter.defaultCenter
                addObserverForName:AVCaptureSessionRuntimeErrorNotification object:session
                queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification* note) {
                    NSError* fault = note.userInfo[AVCaptureSessionErrorKey];
                    SveltynxEmbeddedCamera* camera = observing;
                    if (camera && camera->_generation.load() == generation) {
                        [camera removePreview];
                        if (camera.failed) camera.failed(fault.localizedDescription ?: @"The camera stopped.");
                        dispatch_async(camera->_captureQueue, ^{ [camera stopSession]; });
                    }
                }];
            dispatch_async(self->_captureQueue, ^{
                if (self->_generation.load() != generation) return;
                [session startRunning];
                const BOOL running = session.isRunning;
                dispatch_async(dispatch_get_main_queue(), ^{
                    if (self->_generation.load() != generation) return;
                    if (running && self.ready) self.ready();
                    else if (!running) {
                        [self removePreview];
                        if (self.failed) self.failed(@"The camera did not start.");
                        dispatch_async(self->_captureQueue, ^{ [self stopSession]; });
                    }
                });
            });
        });
    });
}

- (void)focusAt:(NSPoint)point complete:(void (^)(BOOL))complete {
    if (!_preview || !NSPointInRect(point, self.bounds)) {
        complete(NO);
        return;
    }
    const CGPoint local = [_preview convertPoint:point fromLayer:self.layer];
    const CGPoint target = [_preview captureDevicePointOfInterestForPoint:local];
    const unsigned generation = _generation.load();
    dispatch_async(_captureQueue, ^{
        AVCaptureDevice* device = self->_device;
        BOOL focused = NO;
        if (self->_generation.load() == generation && device.focusPointOfInterestSupported &&
            [device isFocusModeSupported:AVCaptureFocusModeAutoFocus] && [device lockForConfiguration:nullptr]) {
            device.focusPointOfInterest = target;
            device.focusMode = AVCaptureFocusModeAutoFocus;
            [device unlockForConfiguration];
            focused = YES;
        }
        dispatch_async(dispatch_get_main_queue(), ^{ complete(focused); });
    });
}

- (void)dispose {
    self.ready = nil;
    self.failed = nil;
    _disposed = YES;
    [self removeWindowObservers];
    [self refresh:NO];
}
@end

namespace {
class CameraView final : public ControlView {
 public:
    using ControlView::ControlView;

    bool OnCreate() override {
        OnMain(^{
            view_ = [SveltynxEmbeddedCamera new];
            view_.ready = ^{
                TriggerEvent("ready", lynx::pub::LynxValue(lynx::pub::LynxValue::kCreateAsMapTag));
            };
            view_.failed = ^(NSString* message) {
                lynx::pub::LynxValue detail(lynx::pub::LynxValue::kCreateAsMapTag);
                detail.SetProperty("message", lynx::pub::LynxValue(message.UTF8String ?: ""));
                TriggerEvent("failed", std::move(detail));
            };
        });
        return true;
    }

    void OnPropertiesChanged(const lynx::pub::LynxValue& attrs, const lynx::pub::LynxValue&) override {
        OnMain(^{
            bool reconfigure = false;
            const auto assign = [&](const char* key, NSString* current, void (^set)(NSString*)) {
                if (!attrs.HasProperty(key)) return;
                NSString* value = Text(attrs, key);
                if ([current isEqualToString:value]) return;
                reconfigure = true;
                set(value);
            };
            assign("facing", view_.facing, ^(NSString* value) { view_.facing = value; });
            assign("mode", view_.mode, ^(NSString* value) { view_.mode = value; });
            assign("video-quality", view_.quality, ^(NSString* value) { view_.quality = value; });
            if (attrs.HasProperty("active")) view_.wantsPreview = attrs.GetProperty("active").Bool();
            if (attrs.HasProperty("zoom")) view_.zoom = attrs.GetProperty("zoom").Number();
            if (attrs.HasProperty("torch")) view_.torch = attrs.GetProperty("torch").Bool();
            [view_ refresh:reconfigure];
            if (attrs.HasProperty("zoom") || attrs.HasProperty("torch")) [view_ applyLens];
        });
    }

    void OnMethodInvoked(const char* method, const lynx::pub::LynxValue& params,
                         std::function<void(int, lynx::pub::LynxValue&&)> reply) override {
        if (method && std::string(method) == "focusCamera") {
            const NSPoint point = NSMakePoint(params.GetProperty("x").Number(), params.GetProperty("y").Number());
            OnMain(^{
                if (!view_) {
                    reply(kInvalidStateError, lynx::pub::LynxValue(false));
                    return;
                }
                [view_ focusAt:point complete:^(BOOL focused) {
                    reply(kSuccess, lynx::pub::LynxValue(focused == YES));
                }];
            });
            return;
        }
        ControlView::OnMethodInvoked(method, params, std::move(reply));
    }

    void OnDestroy() override {
        ControlView::OnDestroy();
        OnMain(^{
            [view_ dispose];
            view_ = nil;
        });
    }

 private:
    NSView* Control() const override { return view_; }

    void OnVisible(bool visible) override {
        view_.visibleInLynx = visible;
        [view_ refresh:NO];
    }

    SveltynxEmbeddedCamera* view_ = nil;
};

lynx_native_view_t* CreateCamera(void* view) { return (new CameraView(view))->native_view(); }
}  // namespace

LYNX_REGISTER_ELEMENT("SveltynxDesktopCamera", "native-camera", CreateCamera, false, nullptr)
