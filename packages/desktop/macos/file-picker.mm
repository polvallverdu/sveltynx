#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

#include "window-request.h"

namespace {
using sveltynx::desktop::FinishJSON;
using sveltynx::desktop::ReadText;
using sveltynx::desktop::StringOption;

UTType* ContentType(NSString* mime) {
    if ([mime isEqualToString:@"*/*"]) return UTTypeItem;
    if ([mime isEqualToString:@"image/*"]) return UTTypeImage;
    if ([mime isEqualToString:@"video/*"]) return UTTypeMovie;
    if ([mime isEqualToString:@"audio/*"]) return UTTypeAudio;
    if ([mime isEqualToString:@"text/*"]) return UTTypeText;
    UTType* type = [UTType typeWithMIMEType:mime];
    return !type || type.dynamic ? UTTypeItem : type;
}
}  // namespace

napi_value PickFiles(napi_env env, napi_callback_info info) {
    NSView* view;
    NSDictionary* options;
    napi_threadsafe_function callback;
    if (!sveltynx::desktop::ReadWindowRequest(env, info, "Sveltynx file picker", view, options, callback)) {
        return nullptr;
    }

    dispatch_async(dispatch_get_main_queue(), ^{
        NSWindow* window = view.window;
        if (!window || window.attachedSheet) {
            FinishJSON(callback, @{@"paths": @[]});
            return;
        }

        NSOpenPanel* panel = [NSOpenPanel openPanel];
        panel.canChooseFiles = YES;
        panel.canChooseDirectories = NO;
        id multiple = options[@"multipleFiles"];
        panel.allowsMultipleSelection = [multiple isKindOfClass:NSNumber.class] && [multiple boolValue];

        NSMutableArray<UTType*>* types = [NSMutableArray array];
        id mimes = options[@"mimeTypes"];
        if ([mimes isKindOfClass:NSArray.class]) {
            for (id mime in mimes) {
                if ([mime isKindOfClass:NSString.class] && [mime length]) [types addObject:ContentType(mime)];
            }
        }
        if (types.count && ![types containsObject:UTTypeItem]) panel.allowedContentTypes = types;

        NSString* initial = StringOption(options, @"initialUri");
        NSURL* url = initial ? [NSURL URLWithString:initial] : nil;
        if (url.isFileURL) panel.directoryURL = url;

        [panel beginSheetModalForWindow:window completionHandler:^(NSModalResponse response) {
            NSMutableArray<NSString*>* paths = [NSMutableArray array];
            if (response == NSModalResponseOK) {
                for (NSURL* selected in panel.URLs) {
                    if (selected.path) [paths addObject:selected.path];
                }
            }
            FinishJSON(callback, @{@"paths": paths});
        }];
    });
    return nullptr;
}

napi_value FileMimeType(napi_env env, napi_callback_info info) {
    size_t argc = 1;
    napi_value args[1];
    napi_value value;
    napi_get_null(env, &value);
    if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc != 1) return value;
    NSString* extension = ReadText(env, args[0]);
    if (!extension.length) return value;
    NSString* mime = [extension.lowercaseString isEqualToString:@"bin"] ? @"application/octet-stream"
        : [UTType typeWithFilenameExtension:extension].preferredMIMEType;
    if (mime) napi_create_string_utf8(env, mime.UTF8String, NAPI_AUTO_LENGTH, &value);
    return value;
}
