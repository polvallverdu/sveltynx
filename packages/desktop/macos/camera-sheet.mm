#import <AppKit/AppKit.h>
#import <AVFoundation/AVFoundation.h>

#include <cmath>

#include "window-request.h"

namespace {
using sveltynx::desktop::FinishJSON;
using sveltynx::desktop::StringOption;

NSDictionary* Failure(NSString* code, NSString* message) {
    return @{@"error": @{@"code": code, @"message": message}};
}

bool UsageDescription(NSString* key) {
    id value = [NSBundle.mainBundle objectForInfoDictionaryKey:key];
    return [value isKindOfClass:NSString.class] && [value length];
}

AVCaptureDevice* Camera(NSDictionary* options) {
    NSString* side = StringOption(options, @"cameraType");
    const AVCaptureDevicePosition position = [side isEqualToString:@"back"]
        ? AVCaptureDevicePositionBack : AVCaptureDevicePositionFront;
    auto devices = [AVCaptureDeviceDiscoverySession
        discoverySessionWithDeviceTypes:@[AVCaptureDeviceTypeBuiltInWideAngleCamera]
        mediaType:AVMediaTypeVideo position:position];
    return devices.devices.firstObject ?: [AVCaptureDevice defaultDeviceWithMediaType:AVMediaTypeVideo];
}

AVCaptureSessionPreset Preset(NSDictionary* options) {
    id value = options[@"videoQuality"];
    if (![value isKindOfClass:NSNumber.class]) return AVCaptureSessionPresetHigh;
    switch ([value integerValue]) {
        case 1: return AVCaptureSessionPresetMedium;
        case 2: return AVCaptureSessionPresetLow;
        case 3: return AVCaptureSessionPreset640x480;
        case 4: return AVCaptureSessionPreset1280x720;
        case 5: return AVCaptureSessionPreset960x540;
        default: return AVCaptureSessionPresetHigh;
    }
}

}  // namespace

@interface SveltynxCameraSheet : NSObject <AVCapturePhotoCaptureDelegate, AVCaptureFileOutputRecordingDelegate>
@property(nonatomic) napi_threadsafe_function callback;
@property(nonatomic, weak) NSWindow* parent;
@property(nonatomic, strong) NSPanel* panel;
@property(nonatomic, strong) NSView* preview;
@property(nonatomic, strong) NSButton* photoButton;
@property(nonatomic, strong) NSButton* videoButton;
@property(nonatomic, strong) NSTextField* status;
@property(nonatomic, strong) AVCaptureSession* session;
@property(nonatomic, strong) AVCapturePhotoOutput* photo;
@property(nonatomic, strong) AVCaptureMovieFileOutput* movie;
@property(nonatomic, strong) dispatch_queue_t captureQueue;
@property(nonatomic, strong) NSURL* folder;
@property(nonatomic, strong) id closeObserver;
@property(nonatomic, strong) id runtimeObserver;
@property(nonatomic) BOOL moviePending;
@property(nonatomic) BOOL canceled;
- (void)setup:(NSDictionary*)options device:(AVCaptureDevice*)device;
- (void)finish:(NSDictionary*)result;
- (void)cancel:(id)sender;
@end

namespace {
// The sheet and its state are owned by the AppKit queue.
SveltynxCameraSheet* active;
}

@implementation SveltynxCameraSheet
- (NSButton*)button:(NSString*)title action:(SEL)action x:(CGFloat)x {
    NSButton* button = [NSButton buttonWithTitle:title target:self action:action];
    button.frame = NSMakeRect(x, 13, 120, 30);
    return button;
}

- (void)openPanel {
    self.panel = [[NSPanel alloc] initWithContentRect:NSMakeRect(0, 0, 620, 440)
                    styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
    self.panel.title = @"Camera";
    NSView* content = self.panel.contentView;
    self.preview = [[NSView alloc] initWithFrame:NSMakeRect(0, 58, 620, 382)];
    self.preview.wantsLayer = YES;
    self.preview.layer.backgroundColor = NSColor.blackColor.CGColor;
    [content addSubview:self.preview];

    self.status = [NSTextField labelWithString:@"Starting camera…"];
    self.status.frame = NSMakeRect(18, 19, 204, 24);
    self.status.lineBreakMode = NSLineBreakByTruncatingTail;
    [content addSubview:self.status];

    NSButton* cancel = [self button:@"Cancel" action:@selector(cancel:) x:224];
    cancel.keyEquivalent = @"\033";
    [content addSubview:cancel];
    self.photoButton = [self button:@"Take Photo" action:@selector(takePhoto:) x:350];
    self.photoButton.enabled = NO;
    [content addSubview:self.photoButton];
    self.videoButton = [self button:@"Record Video" action:@selector(toggleMovie:) x:476];
    self.videoButton.enabled = NO;
    [content addSubview:self.videoButton];

    [self.parent beginSheet:self.panel completionHandler:nil];
}

- (void)setup:(NSDictionary*)options device:(AVCaptureDevice*)device {
    [self openPanel];
    self.captureQueue = dispatch_queue_create("dev.sveltynx.camera", DISPATCH_QUEUE_SERIAL);
    self.session = [[AVCaptureSession alloc] init];
    NSArray* media = options[@"mediaTypes"];
    const bool images = [media containsObject:@"images"];
    const bool videos = [media containsObject:@"videos"];
    id limit = options[@"videoMaxDuration"];
    const double duration = [limit isKindOfClass:NSNumber.class] ? [limit doubleValue] : 0;
    dispatch_async(self.captureQueue, ^{
        AVCaptureSession* session = self.session;
        AVCaptureDeviceInput* input = [AVCaptureDeviceInput deviceInputWithDevice:device error:nullptr];
        if (!input || ![session canAddInput:input]) {
            dispatch_async(dispatch_get_main_queue(), ^{
                [self finish:Failure(@"ERR_CAMERA", @"Could not open the camera input")];
            });
            return;
        }

        [session beginConfiguration];
        [session addInput:input];
        AVCaptureSessionPreset preset = videos ? Preset(options) : AVCaptureSessionPresetPhoto;
        if ([session canSetSessionPreset:preset]) session.sessionPreset = preset;

        if (images) {
            AVCapturePhotoOutput* photo = [[AVCapturePhotoOutput alloc] init];
            if ([session canAddOutput:photo]) {
                [session addOutput:photo];
                self.photo = photo;
            }
        }
        if (videos) {
            AVCaptureMovieFileOutput* movie = [[AVCaptureMovieFileOutput alloc] init];
            if ([session canAddOutput:movie]) {
                [session addOutput:movie];
                if (std::isfinite(duration) && duration > 0) {
                    movie.maxRecordedDuration = CMTimeMakeWithSeconds(duration, 600);
                }
                self.movie = movie;
            }
        }
        [session commitConfiguration];
        dispatch_async(dispatch_get_main_queue(), ^{
            if (!self.callback) return;
            if (!self.photo && !self.movie) {
                [self finish:Failure(@"ERR_CAMERA", @"The camera does not support the requested capture modes")];
                return;
            }
            AVCaptureVideoPreviewLayer* layer = [AVCaptureVideoPreviewLayer layerWithSession:session];
            layer.videoGravity = AVLayerVideoGravityResizeAspect;
            layer.frame = self.preview.bounds;
            [self.preview.layer addSublayer:layer];

            __weak SveltynxCameraSheet* observing = self;
            self.runtimeObserver = [NSNotificationCenter.defaultCenter
                addObserverForName:AVCaptureSessionRuntimeErrorNotification object:session queue:NSOperationQueue.mainQueue
                usingBlock:^(NSNotification* note) {
                    NSError* error = note.userInfo[AVCaptureSessionErrorKey];
                    [observing finish:Failure(@"ERR_CAMERA", error.localizedDescription ?: @"The camera stopped")];
                }];
            dispatch_async(self.captureQueue, ^{
                [session startRunning];
                const BOOL running = session.isRunning;
                dispatch_async(dispatch_get_main_queue(), ^{
                    if (!self.callback) return;
                    if (!running) {
                        [self finish:Failure(@"ERR_CAMERA", @"The camera did not start")];
                        return;
                    }
                    self.status.stringValue = @"";
                    self.photoButton.enabled = self.photo != nil;
                    self.videoButton.enabled = self.movie != nil;
                });
            });
        });
    });
}

- (void)takePhoto:(id)sender {
    self.photoButton.enabled = NO;
    self.videoButton.enabled = NO;
    self.status.stringValue = @"Capturing photo…";
    dispatch_async(self.captureQueue, ^{
        if (![self.photo.availablePhotoCodecTypes containsObject:AVVideoCodecTypeJPEG]) {
            dispatch_async(dispatch_get_main_queue(), ^{
                [self finish:Failure(@"ERR_CAMERA", @"The camera does not support JPEG capture")];
            });
            return;
        }
        AVCapturePhotoSettings* settings = [AVCapturePhotoSettings photoSettingsWithFormat:
            @{AVVideoCodecKey: AVVideoCodecTypeJPEG}];
        [self.photo capturePhotoWithSettings:settings delegate:self];
    });
}

- (void)captureOutput:(AVCapturePhotoOutput*)output didFinishProcessingPhoto:(AVCapturePhoto*)photo
                     error:(NSError*)error {
    NSData* data = error ? nil : photo.fileDataRepresentation;
    dispatch_async(dispatch_get_main_queue(), ^{ [self savePhoto:data error:error]; });
}

- (void)savePhoto:(NSData*)data error:(NSError*)error {
    if (!self.callback) return;
    if (!data) {
        [self finish:Failure(@"ERR_CAMERA", error.localizedDescription ?: @"No photo was captured")];
        return;
    }
    NSURL* file = [self.folder URLByAppendingPathComponent:@"Photo.jpg"];
    dispatch_async(self.captureQueue, ^{
        NSError* writing;
        const BOOL saved = [data writeToURL:file options:NSDataWritingAtomic error:&writing];
        dispatch_async(dispatch_get_main_queue(), ^{
            [self finish:saved ? @{@"value": file.absoluteString}
                                : Failure(@"ERR_CAMERA", writing.localizedDescription ?: @"Could not save the photo")];
        });
    });
}

- (void)startMovie {
    if (!self.callback) return;
    self.moviePending = YES;
    NSURL* file = [self.folder URLByAppendingPathComponent:@"Video.mov"];
    dispatch_async(self.captureQueue, ^{
        AVCaptureSession* session = self.session;
        if (UsageDescription(@"NSMicrophoneUsageDescription") &&
            [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio] == AVAuthorizationStatusAuthorized) {
            AVCaptureDevice* microphone = [AVCaptureDevice defaultDeviceWithMediaType:AVMediaTypeAudio];
            AVCaptureDeviceInput* input = microphone
                ? [AVCaptureDeviceInput deviceInputWithDevice:microphone error:nullptr] : nil;
            if (input && [session canAddInput:input]) {
                [session beginConfiguration];
                [session addInput:input];
                [session commitConfiguration];
            }
        }
        [self.movie startRecordingToOutputFileURL:file recordingDelegate:self];
    });
}

- (void)toggleMovie:(id)sender {
    self.videoButton.enabled = NO;
    if (self.moviePending) {
        self.status.stringValue = @"Saving video…";
        dispatch_async(self.captureQueue, ^{ [self.movie stopRecording]; });
        return;
    }

    self.photoButton.enabled = NO;
    self.status.stringValue = @"Starting video…";
    if (UsageDescription(@"NSMicrophoneUsageDescription") &&
        [AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio] == AVAuthorizationStatusNotDetermined) {
        [AVCaptureDevice requestAccessForMediaType:AVMediaTypeAudio completionHandler:^(BOOL granted) {
            dispatch_async(dispatch_get_main_queue(), ^{ [self startMovie]; });
        }];
    } else [self startMovie];
}

- (void)captureOutput:(AVCaptureFileOutput*)output didStartRecordingToOutputFileAtURL:(NSURL*)url
       fromConnections:(NSArray<AVCaptureConnection*>*)connections {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (self.canceled) {
            dispatch_async(self.captureQueue, ^{ [self.movie stopRecording]; });
            return;
        }
        if (!self.callback) return;
        self.status.stringValue = @"Recording video…";
        self.videoButton.title = @"Stop Recording";
        self.videoButton.enabled = YES;
    });
}

- (void)captureOutput:(AVCaptureFileOutput*)output didFinishRecordingToOutputFileAtURL:(NSURL*)url
       fromConnections:(NSArray<AVCaptureConnection*>*)connections error:(NSError*)error {
    dispatch_async(dispatch_get_main_queue(), ^{
        self.moviePending = NO;
        if (self.canceled) [self finish:@{@"value": NSNull.null}];
        else if (!error || [error.userInfo[AVErrorRecordingSuccessfullyFinishedKey] boolValue]) {
            [self finish:@{@"value": url.absoluteString}];
        } else [self finish:Failure(@"ERR_CAMERA", error.localizedDescription ?: @"Could not record video")];
    });
}

- (void)cancel:(id)sender {
    self.canceled = YES;
    if (self.moviePending) {
        self.photoButton.enabled = NO;
        self.videoButton.enabled = NO;
        dispatch_async(self.captureQueue, ^{ [self.movie stopRecording]; });
    } else [self finish:@{@"value": NSNull.null}];
}

- (void)finish:(NSDictionary*)result {
    if (!self.callback) return;
    const auto callback = self.callback;
    self.callback = nullptr;
    if (self.closeObserver) [NSNotificationCenter.defaultCenter removeObserver:self.closeObserver];
    if (self.runtimeObserver) [NSNotificationCenter.defaultCenter removeObserver:self.runtimeObserver];
    if (self.panel.sheetParent) [self.panel.sheetParent endSheet:self.panel];
    [self.panel orderOut:nil];
    if (self.canceled) result = @{@"value": NSNull.null};
    if (!self.captureQueue) {
        active = nil;
        FinishJSON(callback, result);
        return;
    }

    dispatch_async(self.captureQueue, ^{
        [self.session stopRunning];
        dispatch_async(dispatch_get_main_queue(), ^{
            active = nil;
            FinishJSON(callback, result);
        });
    });
}
@end

napi_value ShowCamera(napi_env env, napi_callback_info info) {
    NSView* view;
    NSDictionary* options;
    napi_threadsafe_function callback;
    if (!sveltynx::desktop::ReadWindowRequest(env, info, "Sveltynx camera", view, options, callback)) {
        return nullptr;
    }

    dispatch_async(dispatch_get_main_queue(), ^{
        NSWindow* window = view.window;
        if (!window.isVisible) {
            FinishJSON(callback, Failure(@"ERR_NO_SCREEN", @"The app has no window for the camera"));
            return;
        }
        if (active || window.attachedSheet) {
            FinishJSON(callback, @{@"value": NSNull.null});
            return;
        }
        if (!UsageDescription(@"NSCameraUsageDescription")) {
            FinishJSON(callback, Failure(@"ERR_MISSING_CAMERA_PERMISSION",
                @"Camera capture requires a macOS app with NSCameraUsageDescription"));
            return;
        }
        NSString* folder = StringOption(options, @"folder");
        id media = options[@"mediaTypes"];
        if (!folder.length || ![media isKindOfClass:NSArray.class] ||
            (![media containsObject:@"images"] && ![media containsObject:@"videos"])) {
            FinishJSON(callback, Failure(@"ERR_INVALID_ARGUMENT", @"Expected a cache folder and media types"));
            return;
        }

        SveltynxCameraSheet* sheet = [[SveltynxCameraSheet alloc] init];
        active = sheet;
        sheet.callback = callback;
        sheet.parent = window;
        sheet.folder = [NSURL fileURLWithPath:folder isDirectory:YES];
        __weak SveltynxCameraSheet* observing = sheet;
        sheet.closeObserver = [NSNotificationCenter.defaultCenter
            addObserverForName:NSWindowWillCloseNotification object:window queue:nil
            usingBlock:^(NSNotification*) { [observing cancel:nil]; }];

        [AVCaptureDevice requestAccessForMediaType:AVMediaTypeVideo completionHandler:^(BOOL granted) {
            dispatch_async(dispatch_get_main_queue(), ^{
                if (!sheet.callback) return;
                if (!granted) {
                    [sheet finish:Failure(@"ERR_MISSING_CAMERA_PERMISSION", @"Camera access was not granted")];
                    return;
                }
                AVCaptureDevice* device = Camera(options);
                if (!device) {
                    [sheet finish:Failure(@"ERR_NO_CAMERA", @"No camera is available")];
                    return;
                }
                [sheet setup:options device:device];
            });
        }];
    });
    return nullptr;
}
