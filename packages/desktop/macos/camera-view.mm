#import <AVFoundation/AVFoundation.h>
#import <CoreImage/CoreImage.h>
#import <objc/runtime.h>

#include <algorithm>
#include <atomic>
#include <cmath>
#include <lynx/registration.h>

#include "barcode-names.h"
#include "frame-processor.h"
#include "overlay-view.h"
#include "window-request.h"

namespace {
using sveltynx::desktop::ControlView;
using sveltynx::desktop::OnMain;

char cameraCache;
char cameraScanner;
char cameraFrameProcessors;
using MediaReply = void (^)(NSDictionary*, NSString*, NSString*);

using Value = lynx::pub::LynxValue;
using ViewReply = std::function<void(int, Value&&)>;

Value FrameValue(id field) {
    if ([field isKindOfClass:NSString.class]) return Value([field UTF8String]);
    if ([field isKindOfClass:NSNumber.class]) {
        if (CFGetTypeID((__bridge CFTypeRef)field) == CFBooleanGetTypeID()) {
            return Value([field boolValue] == YES);
        }
        return Value([field doubleValue]);
    }
    if ([field isKindOfClass:NSArray.class]) {
        Value result(Value::kCreateAsArrayTag);
        uint32_t index = 0;
        for (id item in (NSArray*)field) result.InsertValue(index++, FrameValue(item));
        return result;
    }
    if ([field isKindOfClass:NSDictionary.class]) {
        Value result(Value::kCreateAsMapTag);
        for (NSString* key in (NSDictionary*)field) {
            result.SetProperty(key.UTF8String, FrameValue(field[key]));
        }
        return result;
    }
    return Value(Value::kCreateAsNullTag);
}

MediaReply AnswerMedia(ViewReply reply) {
    return ^(NSDictionary* fields, NSString* code, NSString* message) {
        dispatch_async(dispatch_get_main_queue(), ^{
            Value data(Value::kCreateAsMapTag);
            Value result(Value::kCreateAsMapTag);
            if (code) {
                result.SetProperty("code", Value(code.UTF8String));
                result.SetProperty("message", Value(message.UTF8String));
            } else {
                for (NSString* key in fields) {
                    id value = fields[key];
                    if ([value isKindOfClass:NSNumber.class]) {
                        result.SetProperty(key.UTF8String, Value([value doubleValue]));
                    } else {
                        result.SetProperty(key.UTF8String, Value([value UTF8String]));
                    }
                }
            }
            data.SetProperty(code ? "error" : "value", std::move(result));
            reply(ControlView::kSuccess, std::move(data));
        });
    };
}

NSURL* CameraFile(NSURL* cache, NSString* extension) {
    if (!cache) return nil;
    if ([NSFileManager.defaultManager destinationOfSymbolicLinkAtPath:cache.path error:nullptr]) return nil;
    NSURL* folder = [cache URLByAppendingPathComponent:@"Camera" isDirectory:YES];
    if (![NSFileManager.defaultManager createDirectoryAtURL:folder
        withIntermediateDirectories:YES attributes:nil error:nullptr]) return nil;
    NSArray* keys = @[NSURLIsDirectoryKey, NSURLIsSymbolicLinkKey];
    NSDictionary* info = [folder resourceValuesForKeys:keys error:nullptr];
    if (![info[NSURLIsDirectoryKey] boolValue] || [info[NSURLIsSymbolicLinkKey] boolValue]) return nil;
    return [folder URLByAppendingPathComponent:
        [NSUUID.UUID.UUIDString stringByAppendingPathExtension:extension]];
}

NSDictionary* SavePhoto(NSData* raw, NSURL* file, double quality, bool base64,
                        bool mirror, double zoom) {
    if (!raw.length || !file) return nil;
    CIImage* image = [CIImage imageWithData:raw options:@{kCIImageApplyOrientationProperty: @YES}];
    if (!image) return nil;
    if (mirror) image = [image imageByApplyingOrientation:kCGImagePropertyOrientationUpMirrored];
    const CGRect extent = image.extent;
    const double margin = (1 - 1 / (1 + 3 * zoom)) / 2;
    if (margin > 0) {
        CGRect crop = CGRectIntegral(CGRectInset(extent, extent.size.width * margin, extent.size.height * margin));
        image = [image imageByCroppingToRect:crop];
    }
    CGColorSpaceRef color = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    NSData* jpeg = [[CIContext contextWithOptions:nil] JPEGRepresentationOfImage:image
        colorSpace:color options:@{(__bridge NSString*)kCGImageDestinationLossyCompressionQuality: @(quality)}];
    CGColorSpaceRelease(color);
    if (![jpeg writeToURL:file options:NSDataWritingAtomic error:nullptr]) return nil;
    NSMutableDictionary* result = [@{@"uri": file.absoluteString, @"format": @"jpg",
        @"width": @(CGRectGetWidth(image.extent)), @"height": @(CGRectGetHeight(image.extent))}
        mutableCopy];
    if (base64) result[@"base64"] = [jpeg base64EncodedStringWithOptions:0];
    return result;
}

NSDictionary<AVMetadataObjectType, NSString*>* MetadataTypes() {
    NSMutableDictionary* types = [@{
        AVMetadataObjectTypeAztecCode: @"aztec",
        AVMetadataObjectTypeCode39Code: @"code39",
        AVMetadataObjectTypeCode93Code: @"code93",
        AVMetadataObjectTypeCode128Code: @"code128",
        AVMetadataObjectTypeDataMatrixCode: @"datamatrix",
        AVMetadataObjectTypeEAN8Code: @"ean8",
        AVMetadataObjectTypeEAN13Code: @"ean13",
        AVMetadataObjectTypeITF14Code: @"itf14",
        AVMetadataObjectTypePDF417Code: @"pdf417",
        AVMetadataObjectTypeQRCode: @"qr",
        AVMetadataObjectTypeUPCECode: @"upc_e",
    } mutableCopy];
    if (@available(macOS 12.3, *)) types[AVMetadataObjectTypeCodabarCode] = @"codabar";
    return types;
}

Value Point(CGPoint point) {
    Value value(Value::kCreateAsMapTag);
    value.SetProperty("x", Value(point.x));
    value.SetProperty("y", Value(point.y));
    return value;
}

Value ScanResult(NSString* type, NSString* text, CGRect bounds, NSArray<NSValue*>* points) {
    Value result(Value::kCreateAsMapTag);
    result.SetProperty("type", Value(type.UTF8String));
    result.SetProperty("data", Value(text.UTF8String));
    Value corners(Value::kCreateAsArrayTag);
    uint32_t i = 0;
    for (NSValue* point in points) corners.InsertValue(i++, Point(point.pointValue));
    result.SetProperty("cornerPoints", corners);
    Value box(Value::kCreateAsMapTag);
    box.SetProperty("origin", Point(bounds.origin));
    Value size(Value::kCreateAsMapTag);
    size.SetProperty("width", Value(bounds.size.width));
    size.SetProperty("height", Value(bounds.size.height));
    box.SetProperty("size", size);
    result.SetProperty("bounds", box);
    return result;
}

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

@interface SveltynxPhotoCapture : NSObject <AVCapturePhotoCaptureDelegate>
@property(nonatomic, copy) void (^finished)(NSData*, NSError*);
@property(nonatomic, copy) MediaReply reply;
@end

@implementation SveltynxPhotoCapture {
    NSData* _photo;
    NSError* _failure;
}

- (void)captureOutput:(AVCapturePhotoOutput*)output didFinishProcessingPhoto:(AVCapturePhoto*)photo
                error:(NSError*)error {
    _failure = error;
    _photo = error ? nil : photo.fileDataRepresentation;
}

- (void)captureOutput:(AVCapturePhotoOutput*)output
    didFinishCaptureForResolvedSettings:(AVCaptureResolvedPhotoSettings*)settings error:(NSError*)error {
    self.finished(_photo, error ?: _failure);
}
@end

@interface SveltynxMovieCapture : NSObject <AVCaptureFileOutputRecordingDelegate>
@property(nonatomic, strong) dispatch_queue_t queue;
@property(nonatomic, copy) void (^finished)(NSURL*, NSError*);
@property(nonatomic) BOOL stopRequested;
- (void)stop:(AVCaptureMovieFileOutput*)output;
@end

@implementation SveltynxMovieCapture
// The capture queue owns the stop flag, including requests before recording starts.
- (void)stop:(AVCaptureMovieFileOutput*)output {
    if (self.stopRequested) return;
    self.stopRequested = YES;
    if (output.isRecording) [output stopRecording];
}

- (void)captureOutput:(AVCaptureFileOutput*)output didStartRecordingToOutputFileAtURL:(NSURL*)url
      fromConnections:(NSArray<AVCaptureConnection*>*)connections {
    dispatch_async(self.queue, ^{
        if (self.stopRequested && output.isRecording) [output stopRecording];
    });
}

- (void)captureOutput:(AVCaptureFileOutput*)output didFinishRecordingToOutputFileAtURL:(NSURL*)url
      fromConnections:(NSArray<AVCaptureConnection*>*)connections error:(NSError*)error {
    dispatch_async(self.queue, ^{
        if (self.finished) self.finished(url, error);
        self.finished = nil;
    });
}
@end

@interface SveltynxEmbeddedCamera : NSView <AVCaptureMetadataOutputObjectsDelegate>
@property(nonatomic, copy) void (^ready)(void);
@property(nonatomic, copy) void (^failed)(NSString*);
@property(nonatomic, copy) void (^frameResult)(NSDictionary*);
@property(nonatomic, copy) void (^scanned)(NSString*, NSString*, CGRect, NSArray<NSValue*>*);
@property(nonatomic, copy) NSString* facing;
@property(nonatomic, copy) NSString* mode;
@property(nonatomic, copy) NSString* quality;
@property(nonatomic, copy) NSString* flash;
@property(nonatomic, copy) NSString* barcodeTypes;
@property(nonatomic, copy) NSString* frameProcessor;
@property(nonatomic) BOOL wantsPreview;
@property(nonatomic) BOOL visibleInLynx;
@property(nonatomic) BOOL torch;
@property(nonatomic) BOOL mute;
@property(nonatomic) double zoom;
- (void)refresh:(BOOL)reconfigure;
- (void)applyLens;
- (void)focusAt:(NSPoint)point complete:(void (^)(BOOL))complete;
- (void)takePhotoWithQuality:(double)quality base64:(BOOL)base64 mirror:(BOOL)mirror
                       reply:(MediaReply)reply;
- (void)recordFor:(double)seconds fileSize:(double)bytes reply:(MediaReply)reply;
- (void)stopRecording:(void (^)(void))complete;
- (void)dispose;
@end

@implementation SveltynxEmbeddedCamera {
    dispatch_queue_t _captureQueue;
    AVCaptureSession* _session;
    AVCaptureDevice* _device;
    AVCapturePhotoOutput* _photoOutput;
    AVCaptureMovieFileOutput* _movieOutput;
    SveltynxMovieCapture* _recording;
    NSMutableSet<SveltynxPhotoCapture*>* _photos;
    AVCaptureVideoPreviewLayer* _preview;
    AVCaptureMetadataOutput* _visibleScanner;
    SveltynxCameraFrames* _frames;
    NSDictionary<AVMetadataObjectType, NSString*>* _metadataTypes;
    NSMutableDictionary<NSArray*, NSNumber*>* _sightings;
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
        _photos = [NSMutableSet set];
        _sightings = [NSMutableDictionary dictionary];
        _metadataTypes = MetadataTypes();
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
    _visibleScanner = nil;
    [_sightings removeAllObjects];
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
    [_recording stop:_movieOutput];
    [_session stopRunning];
    _recording = nil;
    _movieOutput = nil;
    _frames = nil;
    for (SveltynxPhotoCapture* capture in _photos) {
        capture.reply(nil, @"ERR_CAMERA_NOT_READY", @"The camera stopped");
    }
    [_photos removeAllObjects];
    _photoOutput = nil;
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
    const BOOL takePhotos = ![self.mode isEqualToString:@"video"];
    NSSet* types = self.barcodeTypes.length
        ? [NSSet setWithArray:[self.barcodeTypes componentsSeparatedByString:@","]] : nil;
    NSNumber* scannerSetting = window ? objc_getAssociatedObject(window, &cameraScanner) : nil;
    const bool scannerEnabled = !scannerSetting || scannerSetting.boolValue;
    NSString* processorName = self.frameProcessor;
    NSDictionary* processors = window ? objc_getAssociatedObject(window, &cameraFrameProcessors) : nil;
    NSString* className = processorName.length ? processors[processorName] : nil;
    dispatch_async(_captureQueue, ^{
        [self stopSession];
        if (!visible || self->_generation.load() != generation) return;
        if (types && !scannerEnabled) {
            [self report:@"Barcode scanning is disabled in media.scanner" generation:generation];
            return;
        }
        if (processorName.length && !className) {
            [self report:[NSString stringWithFormat:@"No macOS camera frame processor named \"%@\"", processorName]
              generation:generation];
            return;
        }
        SveltynxCameraFrames* frames = nil;
        if (className) {
            __weak SveltynxEmbeddedCamera* observing = self;
            frames = [[SveltynxCameraFrames alloc] initWithClassName:className result:^(NSDictionary* fields) {
                SveltynxEmbeddedCamera* camera = observing;
                if (camera && camera->_generation.load() == generation && camera.frameResult) {
                    camera.frameResult(fields);
                }
            }];
            if (!frames) {
                [self report:@"Could not initialize the camera frame processor" generation:generation];
                return;
            }
        }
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
        if (frames && ![frames attachToSession:session]) {
            [session commitConfiguration];
            [self report:@"The camera cannot provide frames to the processor" generation:generation];
            return;
        }
        if (takePhotos) {
            AVCapturePhotoOutput* photo = [AVCapturePhotoOutput new];
            if ([session canAddOutput:photo]) {
                [session addOutput:photo];
                self->_photoOutput = photo;
            }
        } else {
            AVCaptureMovieFileOutput* movie = [AVCaptureMovieFileOutput new];
            if ([session canAddOutput:movie]) {
                [session addOutput:movie];
                self->_movieOutput = movie;
            }
        }
        AVCaptureMetadataOutput* scanner = nil;
        if (types) {
            scanner = [AVCaptureMetadataOutput new];
            if (![session canAddOutput:scanner]) {
                [session commitConfiguration];
                self->_photoOutput = nil;
                self->_movieOutput = nil;
                [self report:@"The camera does not support barcode scanning" generation:generation];
                return;
            }
            [session addOutput:scanner];
            [scanner setMetadataObjectsDelegate:self queue:dispatch_get_main_queue()];
        }
        [session commitConfiguration];
        if (scanner) {
            NSMutableArray* selected = [NSMutableArray array];
            for (AVMetadataObjectType type in scanner.availableMetadataObjectTypes) {
                NSString* name = self->_metadataTypes[type];
                if (name && ([types containsObject:name] ||
                    ([name isEqualToString:@"ean13"] && [types containsObject:@"upc_a"]))) {
                    [selected addObject:type];
                }
            }
            scanner.metadataObjectTypes = selected;
        }
        AVCaptureConnection* photoConnection = [self->_photoOutput connectionWithMediaType:AVMediaTypeVideo];
        if (photoConnection.isVideoMirroringSupported) {
            photoConnection.automaticallyAdjustsVideoMirroring = NO;
            photoConnection.videoMirrored = NO;
        }
        self->_frames = frames;
        self->_session = session;
        self->_device = device;
        dispatch_async(dispatch_get_main_queue(), ^{
            if (self->_generation.load() != generation) return;
            self->_visibleScanner = scanner;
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

- (void)emitBarcode:(NSString*)type text:(NSString*)text bounds:(CGRect)bounds
             points:(NSArray<NSValue*>*)points wanted:(NSSet*)wanted now:(double)now {
    type = sveltynx::desktop::BarcodeName(type, text, wanted);
    if (!type || !self.scanned || !self.superview) return;
    CGRect visible = CGRectIntersection(self.bounds, [self convertRect:self.superview.bounds fromView:self.superview]);
    if (!CGRectContainsPoint(visible, CGPointMake(CGRectGetMidX(bounds), CGRectGetMidY(bounds)))) return;
    for (NSArray* key in _sightings.allKeys) {
        if (now - _sightings[key].doubleValue > 1) [_sightings removeObjectForKey:key];
    }
    NSArray* key = @[type, text];
    const bool discovered = !_sightings[key];
    _sightings[key] = @(now);
    if (discovered) self.scanned(type, text, bounds, points);
}

- (void)metadataOutput:(AVCaptureMetadataOutput*)output didOutputMetadataObjects:(NSArray*)objects
        fromConnection:(AVCaptureConnection*)connection {
    if (output != _visibleScanner || !_preview) return;
    NSSet* wanted = [NSSet setWithArray:[self.barcodeTypes componentsSeparatedByString:@","]];
    const double now = NSProcessInfo.processInfo.systemUptime;
    for (AVMetadataObject* object in objects) {
        auto* shown = (AVMetadataMachineReadableCodeObject*)[_preview transformedMetadataObjectForMetadataObject:object];
        if (![shown isKindOfClass:AVMetadataMachineReadableCodeObject.class]) continue;
        CGRect bounds = [self.layer convertRect:shown.bounds fromLayer:_preview];
        NSMutableArray* points = [NSMutableArray array];
        for (id corner in shown.corners) {
            CGPoint point;
            if (CGPointMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)corner, &point)) {
                [points addObject:[NSValue valueWithPoint:[self.layer convertPoint:point fromLayer:_preview]]];
            }
        }
        [self emitBarcode:_metadataTypes[shown.type] text:shown.stringValue bounds:bounds
                   points:points wanted:wanted now:now];
    }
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

- (void)takePhotoWithQuality:(double)quality base64:(BOOL)base64 mirror:(BOOL)mirror
                       reply:(MediaReply)reply {
    const unsigned generation = _generation.load();
    NSWindow* window = self.window;
    NSURL* cache = window ? objc_getAssociatedObject(window, &cameraCache) : nil;
    NSString* flash = self.flash;
    const double zoom = std::isfinite(self.zoom) ? std::clamp(self.zoom, 0.0, 1.0) : 0;
    dispatch_async(_captureQueue, ^{
        if (self->_generation.load() != generation || !self->_session.isRunning || !self->_photoOutput) {
            reply(nil, @"ERR_CAMERA_NOT_READY", @"Photo capture requires an active camera in picture mode");
            return;
        }
        NSURL* file = CameraFile(cache, @"jpg");
        if (!file) {
            reply(nil, @"ERR_PICTURE", @"Could not create the camera cache folder");
            return;
        }
        AVCapturePhotoSettings* settings = [AVCapturePhotoSettings photoSettings];
        if ([self->_photoOutput.availablePhotoCodecTypes containsObject:AVVideoCodecTypeJPEG]) {
            settings = [AVCapturePhotoSettings photoSettingsWithFormat:@{AVVideoCodecKey: AVVideoCodecTypeJPEG}];
        }
        const AVCaptureFlashMode flashMode = [flash isEqualToString:@"on"] ? AVCaptureFlashModeOn
            : [flash isEqualToString:@"auto"] ? AVCaptureFlashModeAuto : AVCaptureFlashModeOff;
        if ([self->_photoOutput.supportedFlashModes containsObject:@(flashMode)]) settings.flashMode = flashMode;
        const BOOL mirrored = mirror && self->_device.position == AVCaptureDevicePositionFront;

        SveltynxPhotoCapture* capture = [SveltynxPhotoCapture new];
        capture.reply = reply;
        __weak SveltynxPhotoCapture* pending = capture;
        capture.finished = ^(NSData* raw, NSError* error) {
            SveltynxPhotoCapture* finished = pending;
            dispatch_async(self->_captureQueue, ^{
                if (!finished || ![self->_photos containsObject:finished]) return;
                [self->_photos removeObject:finished];
                if (self->_generation.load() != generation) {
                    reply(nil, @"ERR_CAMERA_NOT_READY", @"The camera stopped");
                    return;
                }
                NSDictionary* result = error ? nil : SavePhoto(raw, file, quality, base64, mirrored, zoom);
                reply(result, result ? nil : @"ERR_PICTURE",
                    result ? nil : error.localizedDescription ?: @"Could not save the photo");
            });
        };
        [self->_photos addObject:capture];
        [self->_photoOutput capturePhotoWithSettings:settings delegate:capture];
    });
}

- (void)recordFor:(double)seconds fileSize:(double)bytes reply:(MediaReply)reply {
    NSWindow* window = self.window;
    NSURL* cache = window ? objc_getAssociatedObject(window, &cameraCache) : nil;
    const bool mute = self.mute;
    const unsigned generation = _generation.load();
    dispatch_async(_captureQueue, ^{
        AVCaptureConnection* video = [self->_movieOutput connectionWithMediaType:AVMediaTypeVideo];
        if (self->_generation.load() != generation || !self->_session.isRunning || !video.isActive) {
            reply(nil, @"ERR_CAMERA_NOT_READY", @"Recording requires an active camera in video mode");
            return;
        }
        if (self->_recording) {
            reply(nil, @"ERR_RECORDING", @"The camera is already recording");
            return;
        }
        if (!mute && [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio] !=
            AVAuthorizationStatusAuthorized) {
            reply(nil, @"ERR_NO_MICROPHONE", @"Request microphone permission or set mute");
            return;
        }
        if (!std::isfinite(seconds) || !std::isfinite(bytes) || seconds < 0 ||
            bytes < 0 || bytes >= 0x1p63) {
            reply(nil, @"ERR_INVALID_ARGUMENT", @"Expected valid limits in seconds and bytes");
            return;
        }
        CMTime duration = seconds > 0 ? CMTimeMakeWithSeconds(seconds, 600) : kCMTimeInvalid;
        if (seconds > 0 && (!CMTIME_IS_NUMERIC(duration) || duration.value == 0)) {
            reply(nil, @"ERR_INVALID_ARGUMENT", @"The record duration is outside the supported range");
            return;
        }
        NSURL* file = CameraFile(cache, @"mov");
        if (!file) {
            reply(nil, @"ERR_RECORDING", @"Could not create the camera cache folder");
            return;
        }
        AVCaptureSession* session = self->_session;
        AVCaptureDeviceInput* audio = nil;
        if (!mute) {
            AVCaptureDevice* microphone = [AVCaptureDevice defaultDeviceWithMediaType:AVMediaTypeAudio];
            NSError* error;
            if (microphone) audio = [AVCaptureDeviceInput deviceInputWithDevice:microphone error:&error];
            if (!audio || ![session canAddInput:audio]) {
                reply(nil, @"ERR_NO_MICROPHONE", error.localizedDescription ?: @"Could not open a microphone");
                return;
            }
            [session beginConfiguration];
            [session addInput:audio];
            [session commitConfiguration];
        }
        AVCaptureMovieFileOutput* output = self->_movieOutput;
        output.maxRecordedDuration = duration;
        output.maxRecordedFileSize = static_cast<int64_t>(bytes);
        SveltynxMovieCapture* recording = [SveltynxMovieCapture new];
        recording.queue = self->_captureQueue;
        self->_recording = recording;
        recording.finished = ^(NSURL* saved, NSError* error) {
            if (self->_movieOutput == output) {
                self->_recording = nil;
                if (audio) {
                    [session beginConfiguration];
                    [session removeInput:audio];
                    [session commitConfiguration];
                }
            }
            if (saved && (!error || [error.userInfo[AVErrorRecordingSuccessfullyFinishedKey] boolValue])) {
                reply(@{@"uri": saved.absoluteString}, nil, nil);
            } else {
                [NSFileManager.defaultManager removeItemAtURL:file error:nullptr];
                reply(nil, @"ERR_RECORDING", error.localizedDescription ?: @"Could not record video");
            }
        };
        [output startRecordingToOutputFileURL:file recordingDelegate:recording];
    });
}

- (void)stopRecording:(void (^)(void))complete {
    dispatch_async(_captureQueue, ^{
        [self->_recording stop:self->_movieOutput];
        dispatch_async(dispatch_get_main_queue(), complete);
    });
}

- (void)dispose {
    self.ready = nil;
    self.failed = nil;
    self.frameResult = nil;
    self.scanned = nil;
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
            view_.scanned = ^(NSString* type, NSString* text, CGRect bounds, NSArray<NSValue*>* points) {
                TriggerEvent("scanned", ScanResult(type, text, bounds, points));
            };
            view_.frameResult = ^(NSDictionary* fields) {
                TriggerEvent("frameresult", FrameValue(fields));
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
            assign("barcode-types", view_.barcodeTypes, ^(NSString* value) { view_.barcodeTypes = value; });
            assign("frame-processor", view_.frameProcessor, ^(NSString* value) { view_.frameProcessor = value; });
            if (attrs.HasProperty("active")) view_.wantsPreview = attrs.GetProperty("active").Bool();
            if (attrs.HasProperty("zoom")) view_.zoom = attrs.GetProperty("zoom").Number();
            if (attrs.HasProperty("torch")) view_.torch = attrs.GetProperty("torch").Bool();
            if (attrs.HasProperty("flash")) view_.flash = Text(attrs, "flash");
            if (attrs.HasProperty("mute")) view_.mute = attrs.GetProperty("mute").Bool();
            [view_ refresh:reconfigure];
            if (attrs.HasProperty("zoom") || attrs.HasProperty("torch")) [view_ applyLens];
        });
    }

    void OnMethodInvoked(const char* method, const lynx::pub::LynxValue& params,
                         std::function<void(int, lynx::pub::LynxValue&&)> reply) override {
        const std::string name = method ? method : "";
        if (name == "takePicture") {
            const double number = params.HasProperty("quality") ? params.GetProperty("quality").Number() : 1;
            const double quality = std::isfinite(number) ? std::clamp(number, 0.0, 1.0) : 1;
            const bool base64 = params.GetProperty("base64").Bool();
            const bool mirror = params.GetProperty("mirror").Bool();
            OnMain(^{
                MediaReply finished = AnswerMedia(reply);
                if (view_) [view_ takePhotoWithQuality:quality base64:base64 mirror:mirror reply:finished];
                else finished(nil, @"ERR_CAMERA_NOT_READY", @"The camera has been removed");
            });
            return;
        }
        if (name == "record") {
            const double seconds = params.GetProperty("maxDuration").Number();
            const double bytes = params.GetProperty("maxFileSize").Number();
            OnMain(^{
                MediaReply finished = AnswerMedia(reply);
                if (view_) [view_ recordFor:seconds fileSize:bytes reply:finished];
                else finished(nil, @"ERR_CAMERA_NOT_READY", @"The camera has been removed");
            });
            return;
        }
        if (name == "stopRecording") {
            OnMain(^{
                void (^stopped)(void) = ^{ reply(kSuccess, Value(Value::kCreateAsNullTag)); };
                if (view_) [view_ stopRecording:stopped];
                else stopped();
            });
            return;
        }
        if (name == "focusCamera") {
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

napi_value ConfigureCameraView(napi_env env, napi_callback_info info) {
    size_t count = 4;
    napi_value args[4];
    if (napi_get_cb_info(env, info, &count, args, nullptr, nullptr) != napi_ok || count != 4) {
        napi_throw_type_error(env, nullptr, "Expected a Lynxtron window and camera configuration");
        return nullptr;
    }
    NSView* view = sveltynx::desktop::ReadWindowHandle(env, args[0]);
    NSString* address = sveltynx::desktop::ReadText(env, args[1]);
    NSURL* cache = address ? [NSURL URLWithString:address] : nil;
    bool scanner;
    if (!view || !cache.isFileURL || napi_get_value_bool(env, args[2], &scanner) != napi_ok) {
        napi_throw_type_error(env, nullptr, "Expected a Lynxtron window and file URL");
        return nullptr;
    }
    NSDictionary* options = sveltynx::desktop::ReadOptions(env, args[3]);
    if (!options) return nullptr;
    NSString* error;
    NSDictionary* processors = sveltynx::desktop::LoadFrameProcessors(options[@"libraries"], error);
    if (!processors) {
        napi_throw_error(env, nullptr, error.UTF8String);
        return nullptr;
    }
    __block BOOL configured = NO;
    OnMain(^{
        NSWindow* window = view.window;
        if (!window) return;
        objc_setAssociatedObject(window, &cameraCache, cache, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
        objc_setAssociatedObject(window, &cameraScanner, @(scanner), OBJC_ASSOCIATION_RETAIN_NONATOMIC);
        objc_setAssociatedObject(window, &cameraFrameProcessors, processors, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
        configured = YES;
    });
    if (!configured) {
        napi_throw_error(env, nullptr, "Could not find the AppKit camera window");
        return nullptr;
    }
    napi_value result;
    napi_get_undefined(env, &result);
    return result;
}
