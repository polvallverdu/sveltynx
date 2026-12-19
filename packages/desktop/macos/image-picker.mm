#import <AVFoundation/AVFoundation.h>
#import <ImageIO/ImageIO.h>
#import <Photos/Photos.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <memory>
#include <type_traits>

#include "window-request.h"

namespace {
using sveltynx::desktop::FinishJSON;
using sveltynx::desktop::ReadOptions;
using sveltynx::desktop::ReadReply;
using sveltynx::desktop::StringOption;

template<typename Ref> using CFObject =
    std::unique_ptr<std::remove_pointer_t<Ref>, decltype(&CFRelease)>;

NSDictionary* Failure(NSString* code, NSString* message) {
    return @{@"error": @{@"code": code, @"message": message}};
}

NSDictionary* MediaError() {
    return Failure(@"ERR_FAILED_TO_READ", @"The selected media could not be read");
}

bool Enabled(NSDictionary* fields, NSString* key) {
    id value = fields[key];
    return [value isKindOfClass:NSNumber.class] && [value boolValue];
}

NSMutableDictionary* Asset(NSURL* url, UTType* type, NSString* kind, CGFloat width, CGFloat height) {
    NSNumber* size = [NSFileManager.defaultManager attributesOfItemAtPath:url.path error:nullptr][NSFileSize];
    if (!size || !std::isfinite(width) || !std::isfinite(height)) return nil;
    return [@{@"uri": url.absoluteString, @"assetId": NSNull.null, @"type": kind,
              @"fileName": url.lastPathComponent, @"fileSize": size ?: @0,
              @"mimeType": type.preferredMIMEType ?: @"application/octet-stream",
              @"width": @(std::abs(width)), @"height": @(std::abs(height))} mutableCopy];
}

bool Scalar(id value) {
    return [value isKindOfClass:NSString.class] ||
        ([value isKindOfClass:NSNumber.class] && std::isfinite([value doubleValue]));
}

NSDictionary* Exif(NSDictionary* notes) {
    NSMutableDictionary* result = [NSMutableDictionary dictionary];
    for (NSString* field in @[(__bridge NSString*)kCGImagePropertyExifDictionary,
                              (__bridge NSString*)kCGImagePropertyGPSDictionary,
                              (__bridge NSString*)kCGImagePropertyTIFFDictionary]) {
        id metadata = notes[field];
        if (![metadata isKindOfClass:NSDictionary.class]) continue;
        for (NSString* key in (NSDictionary*)metadata) {
            id value = metadata[key];
            NSString* name = [field isEqualToString:(__bridge NSString*)kCGImagePropertyGPSDictionary]
                ? [@"GPS" stringByAppendingString:key] : key;
            if (Scalar(value)) result[name] = value;
            else if ([value isKindOfClass:NSArray.class]) {
                bool valid = true;
                for (id element in (NSArray*)value) valid &= Scalar(element);
                if (valid) result[name] = value;
            }
        }
    }
    return result;
}

NSURL* Compress(NSURL* original, CGImageSourceRef source, NSNumber* quality) {
    NSFileManager* files = NSFileManager.defaultManager;
    NSURL* folder = original.URLByDeletingLastPathComponent;
    NSURL* staged = [folder URLByAppendingPathComponent:
        [NSUUID.UUID.UUIDString stringByAppendingPathExtension:@"jpg"]];
    CFObject<CGImageDestinationRef> output(
        CGImageDestinationCreateWithURL((__bridge CFURLRef)staged,
                                        (__bridge CFStringRef)UTTypeJPEG.identifier, 1, nullptr),
        CFRelease);
    if (!output) return nil;
    NSDictionary* settings = @{(__bridge NSString*)kCGImageDestinationLossyCompressionQuality: quality};
    CGImageDestinationAddImageFromSource(output.get(), source, 0, (__bridge CFDictionaryRef)settings);
    if (!CGImageDestinationFinalize(output.get())) {
        [files removeItemAtURL:staged error:nullptr];
        return nil;
    }
    output.reset();

    NSURL* url = [original.URLByDeletingPathExtension URLByAppendingPathExtension:@"jpg"];
    if ([url.path caseInsensitiveCompare:original.path] == NSOrderedSame) url = original;
    if (std::rename(staged.fileSystemRepresentation, url.fileSystemRepresentation) == 0) {
        if (url != original) [files removeItemAtURL:original error:nullptr];
        return url;
    }
    [files removeItemAtURL:staged error:nullptr];
    return nil;
}

NSDictionary* Image(NSURL* original, CGImageSourceRef source, NSDictionary* request) {
    NSString* name = (__bridge NSString*)CGImageSourceGetType(source);
    UTType* type = name ? [UTType typeWithIdentifier:name] : nil;
    NSDictionary* notes = CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(source, 0, nullptr));
    if (!type || !notes) return MediaError();
    const NSInteger orientation = [notes[(__bridge NSString*)kCGImagePropertyOrientation] integerValue];
    const bool turned = orientation >= 5 && orientation <= 8;
    const CGFloat width = [notes[(__bridge NSString*)kCGImagePropertyPixelWidth] doubleValue];
    const CGFloat height = [notes[(__bridge NSString*)kCGImagePropertyPixelHeight] doubleValue];
    if (!(width > 0 && height > 0)) return MediaError();

    NSURL* file = original;
    id suppliedQuality = request[@"quality"];
    NSNumber* quality = [suppliedQuality isKindOfClass:NSNumber.class] ? suppliedQuality : @1;
    if (quality.doubleValue < 1 && ![type conformsToType:UTTypePNG] && ![type conformsToType:UTTypeGIF]) {
        file = Compress(file, source, @(std::clamp(quality.doubleValue, 0.0, 1.0)));
        if (!file) return MediaError();
        type = UTTypeJPEG;
    }

    auto asset = Asset(file, type, @"image", turned ? height : width, turned ? width : height);
    if (!asset) return MediaError();
    if (Enabled(request, @"base64")) {
        NSData* data = [NSData dataWithContentsOfURL:file options:NSDataReadingMappedIfSafe error:nullptr];
        if (!data) return MediaError();
        asset[@"base64"] = [data base64EncodedStringWithOptions:0];
    }
    if (Enabled(request, @"exif")) asset[@"exif"] = Exif(notes);
    return @{@"value": asset};
}

NSDictionary* Video(NSURL* file) {
    AVURLAsset* video = [AVURLAsset URLAssetWithURL:file options:nil];
    // Read AVFoundation metadata on a worker queue.
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    AVAssetTrack* track = [video tracksWithMediaType:AVMediaTypeVideo].firstObject;
    if (!track) return MediaError();
    const CGSize size = CGSizeApplyAffineTransform(track.naturalSize, track.preferredTransform);
    const double seconds = CMTimeGetSeconds(video.duration);
#pragma clang diagnostic pop
    UTType* type = [UTType typeWithFilenameExtension:file.pathExtension] ?: UTTypeMovie;
    auto asset = Asset(file, type, @"video", size.width, size.height);
    if (!asset) return MediaError();
    asset[@"duration"] = @(std::isfinite(seconds) ? std::round(seconds * 1000) : 0);
    return @{@"value": asset};
}

NSDictionary* Describe(NSDictionary* request) {
    NSString* path = StringOption(request, @"file");
    id types = request[@"mediaTypes"];
    if (!path.length || ![types isKindOfClass:NSArray.class]) return MediaError();
    NSURL* url = [NSURL fileURLWithPath:path isDirectory:NO];
    CFObject<CGImageSourceRef> image(CGImageSourceCreateWithURL((__bridge CFURLRef)url, nullptr), CFRelease);
    if (image && CGImageSourceGetCount(image.get())) {
        return [types containsObject:@"images"] ? Image(url, image.get(), request) : MediaError();
    }
    if ([types containsObject:@"videos"]) return Video(url);
    return MediaError();
}

NSDictionary* Permission(NSString* status, bool canAsk, NSString* privileges = nil) {
    NSMutableDictionary* value = [@{@"status": status, @"expires": @"never",
                                    @"granted": @([status isEqualToString:@"granted"]),
                                    @"canAskAgain": @(canAsk)} mutableCopy];
    if (privileges) value[@"accessPrivileges"] = privileges;
    return @{@"value": value};
}

NSDictionary* CameraPermission(AVAuthorizationStatus status, bool configured) {
    if (status == AVAuthorizationStatusAuthorized) return Permission(@"granted", true);
    if (status == AVAuthorizationStatusNotDetermined) return Permission(@"undetermined", configured);
    return Permission(@"denied", false);
}

NSDictionary* LibraryPermission(PHAuthorizationStatus status, bool configured) {
    if (status == PHAuthorizationStatusAuthorized) return Permission(@"granted", true, @"all");
    if (status == PHAuthorizationStatusLimited) return Permission(@"granted", true, @"limited");
    if (status == PHAuthorizationStatusNotDetermined) return Permission(@"undetermined", configured, @"none");
    return Permission(@"denied", false, @"none");
}

bool Configured(NSString* key) {
    id value = [NSBundle.mainBundle objectForInfoDictionaryKey:key];
    return [value isKindOfClass:NSString.class] && [value length];
}

void Execute(NSDictionary* request, napi_threadsafe_function callback) {
    NSString* method = StringOption(request, @"method");
    if ([method isEqualToString:@"describe"]) {
        dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
            FinishJSON(callback, Describe(request));
        });
    } else if ([method hasSuffix:@"CameraPermissions"] || [method hasSuffix:@"MicrophonePermissions"]) {
        const bool microphone = [method hasSuffix:@"MicrophonePermissions"];
        const bool configured = Configured(microphone ? @"NSMicrophoneUsageDescription" : @"NSCameraUsageDescription");
        AVMediaType media = microphone ? AVMediaTypeAudio : AVMediaTypeVideo;
        const AVAuthorizationStatus status = [AVCaptureDevice authorizationStatusForMediaType:media];
        const bool requesting = [method hasPrefix:@"request"];
        if (requesting && microphone && !configured) {
            FinishJSON(callback, Failure(@"ERR_NO_MICROPHONE", @"The app has no microphone usage description"));
        } else if (requesting && configured && status == AVAuthorizationStatusNotDetermined) {
            [AVCaptureDevice requestAccessForMediaType:media completionHandler:^(BOOL granted) {
                FinishJSON(callback, CameraPermission([AVCaptureDevice authorizationStatusForMediaType:media], configured));
            }];
        } else FinishJSON(callback, CameraPermission(status, configured));
    } else if ([method isEqualToString:@"getLibraryPermissions"] || [method isEqualToString:@"requestLibraryPermissions"]) {
        const bool writeOnly = Enabled(request, @"writeOnly");
        const bool configured = Configured(writeOnly ? @"NSPhotoLibraryAddUsageDescription"
                                                     : @"NSPhotoLibraryUsageDescription");
        const PHAccessLevel access = writeOnly ? PHAccessLevelAddOnly : PHAccessLevelReadWrite;
        const PHAuthorizationStatus status = [PHPhotoLibrary authorizationStatusForAccessLevel:access];
        if ([method hasPrefix:@"request"] && configured && status == PHAuthorizationStatusNotDetermined) {
            [PHPhotoLibrary requestAuthorizationForAccessLevel:access handler:^(PHAuthorizationStatus updated) {
                FinishJSON(callback, LibraryPermission(updated, configured));
            }];
        } else FinishJSON(callback, LibraryPermission(status, configured));
    } else {
        FinishJSON(callback, Failure(@"ERR_METHOD_MISSING", @"Unknown ImagePicker method"));
    }
}
}  // namespace

napi_value ImagePickerRequest(napi_env env, napi_callback_info info) {
    size_t argc = 2;
    napi_value args[2];
    if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc != 2) {
        napi_throw_type_error(env, nullptr, "Expected image picker options and a callback");
        return nullptr;
    }
    NSDictionary* request = ReadOptions(env, args[0]);
    napi_threadsafe_function callback;
    if (!request || !ReadReply(env, args[1], "Sveltynx ImagePicker", callback)) return nullptr;
    Execute(request, callback);
    return nullptr;
}
