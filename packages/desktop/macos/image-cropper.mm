#import <ImageIO/ImageIO.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

#include <algorithm>
#include <cmath>

#include "movie-trim.h"
#include "window-request.h"

namespace {
using sveltynx::desktop::FinishJSON;
using sveltynx::desktop::StringOption;

NSDictionary* Failure(NSString* code, NSString* message) {
    return @{@"error": @{@"code": code, @"message": message}};
}

CGImageRef OrientedImage(CGImageSourceRef source, size_t limit) {
    NSDictionary* properties = CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(source, 0, nullptr));
    size_t size = std::max([properties[(__bridge NSString*)kCGImagePropertyPixelWidth] unsignedLongLongValue],
                           [properties[(__bridge NSString*)kCGImagePropertyPixelHeight] unsignedLongLongValue]);
    if (!size) return nullptr;
    if (limit) size = std::min(size, limit);
    NSDictionary* options = @{
        (__bridge NSString*)kCGImageSourceCreateThumbnailFromImageAlways: @YES,
        (__bridge NSString*)kCGImageSourceCreateThumbnailWithTransform: @YES,
        (__bridge NSString*)kCGImageSourceThumbnailMaxPixelSize: @(size)
    };
    return CGImageSourceCreateThumbnailAtIndex(source, 0, (__bridge CFDictionaryRef)options);
}

NSDictionary* Save(NSURL* original, CGRect crop, double quality) {
    auto source = CGImageSourceCreateWithURL((__bridge CFURLRef)original, nullptr);
    if (!source) return Failure(@"ERR_FAILED_TO_READ", @"Could not open the selected image");
    CGImageRef image = OrientedImage(source, 0);
    NSString* sourceType = (__bridge NSString*)CGImageSourceGetType(source);
    UTType* outputType = [sourceType isEqualToString:UTTypePNG.identifier] ? UTTypePNG : UTTypeJPEG;
    NSMutableDictionary* properties = [(NSDictionary*)CFBridgingRelease(
        CGImageSourceCopyPropertiesAtIndex(source, 0, nullptr)) mutableCopy];
    CFRelease(source);
    if (!image) return Failure(@"ERR_FAILED_TO_READ", @"Could not decode the selected image");

    const double width = CGImageGetWidth(image);
    const double height = CGImageGetHeight(image);
    const double x = std::round(crop.origin.x * width);
    const double y = std::round(crop.origin.y * height);
    const double side = std::max(1.0, std::round(std::min(crop.size.width * width, crop.size.height * height)));
    CGImageRef part = CGImageCreateWithImageInRect(image, CGRectMake(
        std::clamp(x, 0.0, width - side), std::clamp(y, 0.0, height - side), side, side));
    CGImageRelease(image);
    if (!part) return Failure(@"ERR_FAILED_TO_READ", @"Could not crop the selected image");

    [properties removeObjectForKey:(__bridge NSString*)kCGImagePropertyPixelWidth];
    [properties removeObjectForKey:(__bridge NSString*)kCGImagePropertyPixelHeight];
    properties[(__bridge NSString*)kCGImagePropertyOrientation] = @1;
    properties[(__bridge NSString*)kCGImageDestinationLossyCompressionQuality] = @(quality);
    NSMutableDictionary* exif = [properties[(__bridge NSString*)kCGImagePropertyExifDictionary] mutableCopy];
    if (exif) {
        exif[(__bridge NSString*)kCGImagePropertyExifPixelXDimension] = @(side);
        exif[(__bridge NSString*)kCGImagePropertyExifPixelYDimension] = @(side);
        properties[(__bridge NSString*)kCGImagePropertyExifDictionary] = exif;
    }
    NSURL* file = [original.URLByDeletingLastPathComponent URLByAppendingPathComponent:
        [NSUUID.UUID.UUIDString stringByAppendingPathExtension:outputType.preferredFilenameExtension]];
    auto output = CGImageDestinationCreateWithURL((__bridge CFURLRef)file,
        (__bridge CFStringRef)outputType.identifier, 1, nullptr);
    BOOL saved = NO;
    if (output) {
        CGImageDestinationAddImage(output, part, (__bridge CFDictionaryRef)properties);
        saved = CGImageDestinationFinalize(output);
        CFRelease(output);
    }
    CGImageRelease(part);
    if (!saved) {
        [NSFileManager.defaultManager removeItemAtURL:file error:nullptr];
        return Failure(@"ERR_FAILED_TO_SAVE", @"Could not write the cropped image");
    }
    [NSFileManager.defaultManager removeItemAtURL:original error:nullptr];
    return @{@"value": file.absoluteString};
}
}

@interface SveltynxCropView : NSView
@property(nonatomic, strong) NSImage* image;
@property(nonatomic) CGFloat cropScale;
- (CGRect)normalizedCrop;
@end

@implementation SveltynxCropView {
    NSPoint _center;
    NSPoint _dragOffset;
    BOOL _dragging;
}

- (instancetype)initWithFrame:(NSRect)frame {
    self = [super initWithFrame:frame];
    if (self) {
        _center = NSMakePoint(0.5, 0.5);
        _cropScale = 1;
        [self setAccessibilityElement:YES];
        [self setAccessibilityRole:NSAccessibilityImageRole];
        [self setAccessibilityLabel:@"Crop selection"];
        [self setAccessibilityHelp:@"Drag or use the arrow keys to move the selection"];
    }
    return self;
}

- (BOOL)isFlipped { return YES; }
- (BOOL)acceptsFirstResponder { return YES; }

- (NSRect)imageRect {
    const NSSize size = self.image.size;
    const CGFloat scale = std::min(NSWidth(self.bounds) / size.width, NSHeight(self.bounds) / size.height);
    const NSSize fitted = NSMakeSize(size.width * scale, size.height * scale);
    return NSMakeRect(NSMidX(self.bounds) - fitted.width / 2, NSMidY(self.bounds) - fitted.height / 2,
                      fitted.width, fitted.height);
}

- (NSRect)cropRect {
    const NSRect image = self.imageRect;
    const CGFloat side = std::min(NSWidth(image), NSHeight(image)) * self.cropScale;
    const CGFloat x = NSMinX(image) + _center.x * NSWidth(image) - side / 2;
    const CGFloat y = NSMinY(image) + _center.y * NSHeight(image) - side / 2;
    return NSMakeRect(std::min(std::max(x, NSMinX(image)), NSMaxX(image) - side),
                      std::min(std::max(y, NSMinY(image)), NSMaxY(image) - side), side, side);
}

- (CGRect)normalizedCrop {
    const NSRect image = self.imageRect;
    const NSRect crop = self.cropRect;
    return CGRectMake((NSMinX(crop) - NSMinX(image)) / NSWidth(image),
                      (NSMinY(crop) - NSMinY(image)) / NSHeight(image),
                      NSWidth(crop) / NSWidth(image), NSHeight(crop) / NSHeight(image));
}

- (void)setCropScale:(CGFloat)scale {
    _cropScale = scale;
    self.needsDisplay = YES;
}

- (void)drawRect:(NSRect)dirtyRect {
    [NSColor.windowBackgroundColor setFill];
    NSRectFill(dirtyRect);
    NSRect rect = self.imageRect;
    [self.image drawInRect:rect fromRect:NSZeroRect operation:NSCompositingOperationSourceOver
                 fraction:1 respectFlipped:YES hints:nil];
    const NSRect crop = self.cropRect;
    NSBezierPath* shade = [NSBezierPath bezierPathWithRect:rect];
    [shade appendBezierPathWithRect:crop];
    shade.windingRule = NSWindingRuleEvenOdd;
    [[NSColor.blackColor colorWithAlphaComponent:0.57] setFill];
    [shade fill];
    [NSColor.whiteColor setStroke];
    [NSBezierPath strokeRect:NSInsetRect(crop, 0.5, 0.5)];
}

- (void)moveTo:(NSPoint)point {
    const NSRect image = self.imageRect;
    const CGFloat radius = NSWidth(self.cropRect) / 2;
    point.x = std::min(std::max(point.x, NSMinX(image) + radius), NSMaxX(image) - radius);
    point.y = std::min(std::max(point.y, NSMinY(image) + radius), NSMaxY(image) - radius);
    _center = NSMakePoint((point.x - NSMinX(image)) / NSWidth(image), (point.y - NSMinY(image)) / NSHeight(image));
    self.needsDisplay = YES;
}

- (void)mouseDown:(NSEvent*)event {
    const NSPoint point = [self convertPoint:event.locationInWindow fromView:nil];
    if (!NSPointInRect(point, self.imageRect)) return;
    [self.window makeFirstResponder:self];
    const NSRect crop = self.cropRect;
    _dragging = YES;
    _dragOffset = NSPointInRect(point, crop) ? NSMakePoint(point.x - NSMidX(crop), point.y - NSMidY(crop)) : NSZeroPoint;
    [self mouseDragged:event];
}

- (void)mouseDragged:(NSEvent*)event {
    if (!_dragging) return;
    const NSPoint point = [self convertPoint:event.locationInWindow fromView:nil];
    [self moveTo:NSMakePoint(point.x - _dragOffset.x, point.y - _dragOffset.y)];
}

- (void)mouseUp:(NSEvent*)event { _dragging = NO; }

- (void)keyDown:(NSEvent*)event { [self interpretKeyEvents:@[event]]; }
- (void)moveLeft:(id)sender { [self nudgeX:-4 y:0]; }
- (void)moveRight:(id)sender { [self nudgeX:4 y:0]; }
- (void)moveUp:(id)sender { [self nudgeX:0 y:-4]; }
- (void)moveDown:(id)sender { [self nudgeX:0 y:4]; }
- (void)nudgeX:(CGFloat)x y:(CGFloat)y {
    const NSRect crop = self.cropRect;
    [self moveTo:NSMakePoint(NSMidX(crop) + x, NSMidY(crop) + y)];
}
@end

@interface SveltynxCropSheet : NSObject
@property(nonatomic, strong) NSPanel* panel;
@property(nonatomic, strong) SveltynxCropView* canvas;
@property(nonatomic, weak) NSWindow* parent;
@property(nonatomic, strong) id closing;
- (void)show:(NSImage*)image inWindow:(NSWindow*)parent result:(void (^)(NSModalResponse, CGRect))result;
@end

@implementation SveltynxCropSheet
- (void)show:(NSImage*)image inWindow:(NSWindow*)parent result:(void (^)(NSModalResponse, CGRect))result {
    self.parent = parent;
    self.panel = [[NSPanel alloc] initWithContentRect:NSMakeRect(0, 0, 640, 508)
        styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
    self.panel.title = @"Crop Photo";
    NSView* body = self.panel.contentView;
    self.canvas = [[SveltynxCropView alloc] initWithFrame:NSMakeRect(20, 62, 600, 426)];
    self.canvas.image = image;
    [body addSubview:self.canvas];
    NSTextField* label = [NSTextField labelWithString:@"Crop size"];
    label.frame = NSMakeRect(20, 24, 68, 20);
    [body addSubview:label];
    NSSlider* slider = [NSSlider sliderWithValue:1 minValue:0.1 maxValue:1 target:self action:@selector(resize:)];
    slider.frame = NSMakeRect(94, 21, 228, 24);
    [slider setAccessibilityLabel:@"Crop size"];
    [body addSubview:slider];

    NSButton* cancel = [NSButton buttonWithTitle:@"Cancel" target:self action:@selector(cancel:)];
    cancel.frame = NSMakeRect(431, 15, 91, 32);
    cancel.keyEquivalent = @"\033";
    [body addSubview:cancel];
    NSButton* confirm = [NSButton buttonWithTitle:@"Crop" target:self action:@selector(confirm:)];
    confirm.frame = NSMakeRect(529, 15, 91, 32);
    confirm.keyEquivalent = @"\r";
    [body addSubview:confirm];
    self.panel.initialFirstResponder = self.canvas;
    self.canvas.nextKeyView = slider;
    slider.nextKeyView = cancel;
    cancel.nextKeyView = confirm;
    confirm.nextKeyView = self.canvas;

    __weak SveltynxCropSheet* watching = self;
    self.closing = [NSNotificationCenter.defaultCenter addObserverForName:NSWindowWillCloseNotification
        object:parent queue:nil usingBlock:^(NSNotification*) { [watching cancel:nil]; }];
    [parent beginSheet:self.panel completionHandler:^(NSModalResponse response) {
        [NSNotificationCenter.defaultCenter removeObserver:self.closing];
        [self.panel orderOut:nil];
        result(response, self.canvas.normalizedCrop);
    }];
}
- (void)resize:(NSSlider*)sender { self.canvas.cropScale = sender.doubleValue; }
- (void)cancel:(id)sender { [self.parent endSheet:self.panel returnCode:NSModalResponseCancel]; }
- (void)confirm:(id)sender { [self.parent endSheet:self.panel returnCode:NSModalResponseOK]; }
@end

napi_value EditMedia(napi_env env, napi_callback_info info) {
    NSView* view;
    NSDictionary* options;
    napi_threadsafe_function callback;
    if (!sveltynx::desktop::ReadWindowRequest(env, info, "editMedia", view, options, callback)) return nullptr;
    NSString* file = StringOption(options, @"file");
    const bool videos = [options[@"videos"] isEqual:@YES];
    double quality = [options[@"quality"] isKindOfClass:NSNumber.class] ? [options[@"quality"] doubleValue] : 1;
    quality = std::isfinite(quality) ? std::clamp(quality, 0.0, 1.0) : 1;
    if (!file.length) {
        FinishJSON(callback, Failure(@"ERR_INVALID_ARGUMENT", @"Expected the selected image path"));
    } else {
        NSURL* url = [NSURL fileURLWithPath:file isDirectory:NO];
        auto queue = dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0);
        dispatch_async(queue, ^{
            auto source = CGImageSourceCreateWithURL((__bridge CFURLRef)url, nullptr);
            CGImageRef preview = source ? OrientedImage(source, 1600) : nullptr;
            if (source) CFRelease(source);
            if (!preview) {
                if (videos) TrimMovie(view, url, options, callback);
                else FinishJSON(callback, Failure(@"ERR_FAILED_TO_READ", @"The selected file is not a photo"));
                return;
            }
            dispatch_async(dispatch_get_main_queue(), ^{
                NSImage* image = [[NSImage alloc] initWithCGImage:preview size:NSZeroSize];
                CGImageRelease(preview);
                NSWindow* window = view.window;
                if (!window || window.attachedSheet || !window.isVisible) {
                    FinishJSON(callback, @{@"value": NSNull.null});
                    return;
                }

                SveltynxCropSheet* sheet = [SveltynxCropSheet new];
                [sheet show:image inWindow:window result:^(NSModalResponse response, CGRect crop) {
                    if (response != NSModalResponseOK) {
                        FinishJSON(callback, @{@"value": NSNull.null});
                        return;
                    }
                    dispatch_async(queue, ^{ FinishJSON(callback, Save(url, crop, quality)); });
                }];
            });
        });
    }
    napi_value result;
    napi_get_undefined(env, &result);
    return result;
}
