#import <ImageIO/ImageIO.h>
#import <Vision/Vision.h>

#include <algorithm>
#include <cmath>

#include "window-request.h"

namespace {
using sveltynx::desktop::FinishJSON;
using sveltynx::desktop::ReadOptions;
using sveltynx::desktop::ReadReply;

NSDictionary* Failure(NSString* code, NSString* message) {
    return @{@"error": @{@"code": code, @"message": message}};
}

NSDictionary<NSString*, VNBarcodeSymbology>* Symbologies() {
    NSMutableDictionary* types = [@{
        @"aztec": VNBarcodeSymbologyAztec,
        @"code39": VNBarcodeSymbologyCode39,
        @"code93": VNBarcodeSymbologyCode93,
        @"code128": VNBarcodeSymbologyCode128,
        @"datamatrix": VNBarcodeSymbologyDataMatrix,
        @"ean8": VNBarcodeSymbologyEAN8,
        @"ean13": VNBarcodeSymbologyEAN13,
        @"itf14": VNBarcodeSymbologyITF14,
        @"pdf417": VNBarcodeSymbologyPDF417,
        @"qr": VNBarcodeSymbologyQR,
        @"upc_e": VNBarcodeSymbologyUPCE,
    } mutableCopy];
    if (@available(macOS 12, *)) types[@"codabar"] = VNBarcodeSymbologyCodabar;
    return types;
}

NSArray* Results(NSArray<VNBarcodeObservation*>* observed,
                 NSDictionary<VNBarcodeSymbology, NSString*>* names, NSSet* wanted,
                 double width, double height) {
    NSMutableArray* result = [NSMutableArray array];
    NSMutableSet* seen = [NSMutableSet set];
    for (VNBarcodeObservation* code in observed) {
        NSString* type = names[code.symbology];
        NSString* text = code.payloadStringValue;
        if (!type || !text) continue;
        if ([type isEqualToString:@"ean13"] && text.length == 13 && [text hasPrefix:@"0"] &&
            [wanted containsObject:@"upc_a"]) {
            text = [text substringFromIndex:1];
            type = @"upc_a";
        }
        if (![wanted containsObject:type] || ([type isEqualToString:@"itf14"] && text.length != 14)) continue;
        NSArray* key = @[type, text];
        if ([seen containsObject:key]) continue;
        [seen addObject:key];

        const CGPoint points[] = { code.topLeft, code.topRight, code.bottomRight, code.bottomLeft };
        NSMutableArray* corners = [NSMutableArray arrayWithCapacity:4];
        double left = width;
        double top = height;
        double right = 0;
        double bottom = 0;
        for (CGPoint point : points) {
            const double x = point.x * width;
            const double y = (1 - point.y) * height;
            left = std::min(left, x);
            top = std::min(top, y);
            right = std::max(right, x);
            bottom = std::max(bottom, y);
            [corners addObject:@{@"x": @(x), @"y": @(y)}];
        }
        [result addObject:@{
            @"type": type, @"data": text, @"cornerPoints": corners,
            @"bounds": @{
                @"origin": @{@"x": @(left), @"y": @(top)},
                @"size": @{@"width": @(right - left), @"height": @(bottom - top)}
            },
        }];
    }
    return result;
}

NSDictionary* Scan(NSData* data, NSArray* types) {
    const auto source = CGImageSourceCreateWithData((__bridge CFDataRef)data, nullptr);
    if (!source) return Failure(@"ERR_PICTURE", @"Could not read the barcode image");
    NSDictionary* properties = CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(source, 0, nullptr));
    CFRelease(source);
    if (!properties) return Failure(@"ERR_PICTURE", @"Could not read the barcode image");
    const auto orientation = [properties[(__bridge NSString*)kCGImagePropertyOrientation] unsignedIntValue];
    const bool turned = orientation >= 5 && orientation <= 8;
    const double rawWidth = [properties[(__bridge NSString*)kCGImagePropertyPixelWidth] doubleValue];
    const double rawHeight = [properties[(__bridge NSString*)kCGImagePropertyPixelHeight] doubleValue];
    if (!(rawWidth > 0 && rawHeight > 0 && std::isfinite(rawWidth) && std::isfinite(rawHeight))) {
        return Failure(@"ERR_PICTURE", @"The barcode image has no size");
    }

    NSSet* wanted = [NSSet setWithArray:types];
    auto all = Symbologies();
    NSMutableDictionary<VNBarcodeSymbology, NSString*>* names = [NSMutableDictionary dictionary];
    for (NSString* type in all) {
        if ([wanted containsObject:type] ||
            ([type isEqualToString:@"ean13"] && [wanted containsObject:@"upc_a"])) {
            names[all[type]] = type;
        }
    }
    if (!names.count) return @{@"value": @[]};

    VNDetectBarcodesRequest* request = [[VNDetectBarcodesRequest alloc] init];
    NSArray* selected = names.allKeys;
    if (@available(macOS 12.0, *)) {
        NSArray* supported = [request supportedSymbologiesAndReturnError:nullptr];
        if (supported) {
            selected = [selected filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:
                ^BOOL(NSString* type, NSDictionary*) { return [supported containsObject:type]; }]];
        }
    }
    if (!selected.count) return @{@"value": @[]};
    request.symbologies = selected;
    VNImageRequestHandler* handler = [[VNImageRequestHandler alloc] initWithData:data
        orientation:(CGImagePropertyOrientation)(orientation >= 1 && orientation <= 8 ? orientation : 1) options:@{}];
    NSError* error;
    if (![handler performRequests:@[request] error:&error]) {
        return Failure(@"ERR_PICTURE", error.localizedDescription ?: @"Could not scan the image");
    }
    return @{@"value": Results(request.results, names, wanted, turned ? rawHeight : rawWidth,
                               turned ? rawWidth : rawHeight)};
}
}  // namespace

napi_value ScanBarcodes(napi_env env, napi_callback_info info) {
    size_t argc = 3;
    napi_value args[3];
    void* bytes;
    size_t size;
    if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok ||
        argc != 3 || napi_get_buffer_info(env, args[0], &bytes, &size) != napi_ok) {
        napi_throw_type_error(env, nullptr, "Expected image bytes, barcode options and a callback");
        return nullptr;
    }
    NSDictionary* options = ReadOptions(env, args[1]);
    id types = options[@"types"];
    if (!options) return nullptr;
    if (![types isKindOfClass:NSArray.class]) {
        napi_throw_type_error(env, nullptr, "Expected barcode types");
        return nullptr;
    }
    napi_threadsafe_function callback;
    if (!ReadReply(env, args[2], "Sveltynx barcode scan", callback)) return nullptr;
    NSData* data = [NSData dataWithBytes:bytes length:size];
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
        FinishJSON(callback, Scan(data, types));
    });
    return nullptr;
}
