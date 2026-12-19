#import <CoreLocation/CoreLocation.h>

#include "window-request.h"

#include <cmath>
#include <limits>

using sveltynx::desktop::FinishJSON;
using sveltynx::desktop::StringOption;

@interface SveltynxPositionRequest : NSObject
@property(nonatomic) CLLocationManager* manager;
@property(nonatomic) NSNumber* watch;
@property(nonatomic) napi_threadsafe_function reply;
@end
@implementation SveltynxPositionRequest
@end

#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
@interface SveltynxLocation : NSObject <CLLocationManagerDelegate>
@property(nonatomic) CLLocationManager* authorization;
@property(nonatomic) NSMutableArray<NSValue*>* permissionReplies;
@property(nonatomic) NSMutableDictionary<NSNumber*, SveltynxPositionRequest*>* watches;
@property(nonatomic) NSMapTable<CLLocationManager*, SveltynxPositionRequest*>* positions;
@property(nonatomic) NSMapTable<CLGeocoder*, NSValue*>* geocoders;
@property(nonatomic) CLLocation* last;
@property(nonatomic) NSUInteger permissionGeneration;
@property(nonatomic) napi_threadsafe_function events;
- (void)close;
- (void)requestPermission:(napi_threadsafe_function)reply;
- (void)position:(NSDictionary*)options watch:(NSNumber*)watch reply:(napi_threadsafe_function)reply;
- (void)removeWatch:(NSNumber*)watch;
- (void)geocode:(NSString*)address position:(CLLocation*)position reply:(napi_threadsafe_function)reply;
@end
#pragma clang diagnostic pop

namespace {
using sveltynx::desktop::Result;
SveltynxLocation* session;

void Reply(napi_threadsafe_function callback, id value = nil) {
    FinishJSON(callback, @{@"value": value ?: NSNull.null});
}

void Fail(napi_threadsafe_function callback, NSString* code, NSString* message) {
    FinishJSON(callback, @{@"error": @{@"code": code, @"message": message}});
}

void Emit(napi_threadsafe_function callback, NSString* name, NSDictionary* data) {
    if (!callback) return;
    NSData* json = [NSJSONSerialization dataWithJSONObject:@{@"name": name, @"data": data} options:0 error:nil];
    NSString* text = json ? [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding] : nil;
    if (!text) return;
    auto result = std::make_unique<Result>();
    result->error = false;
    result->value = text.UTF8String ?: "";
    if (napi_call_threadsafe_function(callback, result.get(), napi_tsfn_nonblocking) == napi_ok) result.release();
}

bool Allowed(CLAuthorizationStatus status) {
    return status == kCLAuthorizationStatusAuthorizedAlways;
}

NSDictionary* Permission(CLLocationManager* manager) {
    CLAuthorizationStatus status = manager.authorizationStatus;
    BOOL granted = Allowed(status);
    BOOL canAsk = status == kCLAuthorizationStatusNotDetermined;
    NSString* scope = granted ? @"always" : @"none";
    return @{@"status": granted ? @"granted" : canAsk ? @"undetermined" : @"denied",
        @"expires": @"never", @"canAskAgain": @(canAsk), @"granted": @(granted),
        @"macos": @{@"scope": scope, @"accuracy": manager.accuracyAuthorization == CLAccuracyAuthorizationFullAccuracy
            ? @"full" : @"reduced"}};
}

NSDictionary* UnavailablePermission() {
    return @{@"status": @"denied", @"expires": @"never", @"canAskAgain": @NO, @"granted": @NO};
}

double Numeric(id value, double fallback) {
    if (![value isKindOfClass:NSNumber.class]) return fallback;
    double number = [value doubleValue];
    return std::isfinite(number) ? number : fallback;
}

CLLocationAccuracy Accuracy(NSDictionary* options) {
    double option = Numeric(options[@"accuracy"], 3);
    switch (option >= 1 && option <= 6 ? (NSInteger)option : 3) {
        case 1: return kCLLocationAccuracyThreeKilometers;
        case 2: return kCLLocationAccuracyKilometer;
        case 4: return kCLLocationAccuracyNearestTenMeters;
        case 5: return kCLLocationAccuracyBest;
        case 6: return kCLLocationAccuracyBestForNavigation;
        default: return kCLLocationAccuracyHundredMeters;
    }
}

id Finite(double value, bool known) {
    return known && std::isfinite(value) ? (id)@(value) : NSNull.null;
}

NSDictionary* Position(CLLocation* position) {
    bool simulated = false;
    if (@available(macOS 12.0, *)) simulated = position.sourceInformation.isSimulatedBySoftware;
    return @{@"coords": @{
        @"latitude": @(position.coordinate.latitude), @"longitude": @(position.coordinate.longitude),
        @"accuracy": Finite(position.horizontalAccuracy, position.horizontalAccuracy >= 0),
        @"altitude": Finite(position.altitude, position.verticalAccuracy >= 0),
        @"altitudeAccuracy": Finite(position.verticalAccuracy, position.verticalAccuracy >= 0),
        @"heading": Finite(position.course, position.course >= 0),
        @"speed": Finite(position.speed, position.speed >= 0),
        }, @"timestamp": @(position.timestamp.timeIntervalSince1970 * 1000), @"mocked": @(simulated)};
}

bool Usable(CLLocation* position) {
    return position && CLLocationCoordinate2DIsValid(position.coordinate) &&
        std::isfinite(position.horizontalAccuracy) && position.horizontalAccuracy >= 0;
}

#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
NSDictionary* Address(CLPlacemark* p) {
    NSNull* nilValue = NSNull.null;
    return @{@"city": p.locality ?: (id)nilValue, @"district": p.subLocality ?: (id)nilValue,
        @"streetNumber": p.subThoroughfare ?: (id)nilValue, @"street": p.thoroughfare ?: (id)nilValue,
        @"region": p.administrativeArea ?: (id)nilValue, @"subregion": p.subAdministrativeArea ?: (id)nilValue,
        @"country": p.country ?: (id)nilValue, @"postalCode": p.postalCode ?: (id)nilValue,
        @"name": p.name ?: (id)nilValue, @"isoCountryCode": p.ISOcountryCode ?: (id)nilValue,
        @"timezone": p.timeZone.name ?: (id)nilValue, @"formattedAddress": nilValue};
}
#pragma clang diagnostic pop

NSDictionary* Options(id value) { return [value isKindOfClass:NSDictionary.class] ? value : @{}; }
id At(NSArray* values, size_t index) { return index < values.count ? values[index] : nil; }

void Closed(napi_threadsafe_function callback) {
    Fail(callback, @"ERR_LOCATION_CLOSED", @"The location session closed");
}
}  // namespace

#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
@implementation SveltynxLocation
- (instancetype)init {
    if (self = [super init]) {
        self.permissionReplies = [NSMutableArray array];
        self.watches = [NSMutableDictionary dictionary];
        self.positions = [NSMapTable strongToStrongObjectsMapTable];
        self.geocoders = [NSMapTable strongToStrongObjectsMapTable];
    }
    return self;
}

- (CLLocationManager*)authorization {
    if (!_authorization) {
        _authorization = [CLLocationManager new];
        _authorization.delegate = self;
    }
    return _authorization;
}

- (void)requestPermission:(napi_threadsafe_function)reply {
    CLLocationManager* manager = self.authorization;
    if (manager.authorizationStatus != kCLAuthorizationStatusNotDetermined) {
        Reply(reply, Permission(manager));
        return;
    }
    id usage = [NSBundle.mainBundle objectForInfoDictionaryKey:@"NSLocationWhenInUseUsageDescription"];
    if (![usage isKindOfClass:NSString.class] ||
        ![usage stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length) {
        Fail(reply, @"ERR_LOCATION_CONFIGURATION", @"The macOS app needs NSLocationWhenInUseUsageDescription");
        return;
    }
    [self.permissionReplies addObject:[NSValue valueWithPointer:reply]];
    if (self.permissionReplies.count != 1) return;
    NSUInteger generation = ++self.permissionGeneration;
    [manager requestWhenInUseAuthorization];
    __weak SveltynxLocation* owner = self;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 60 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        SveltynxLocation* active = owner;
        if (active.permissionGeneration == generation) [active finishPermission];
    });
}

- (void)finishPermission {
    NSArray* replies = [self.permissionReplies copy];
    [self.permissionReplies removeAllObjects];
    for (NSValue* value in replies) {
        Reply((napi_threadsafe_function)value.pointerValue, Permission(self.authorization));
    }
}

- (void)locationManagerDidChangeAuthorization:(CLLocationManager*)manager {
    if (manager == _authorization && manager.authorizationStatus != kCLAuthorizationStatusNotDetermined) {
        [self finishPermission];
        if (!Allowed(manager.authorizationStatus)) self.last = nil;
    }
}

- (void)position:(NSDictionary*)options watch:(NSNumber*)watch reply:(napi_threadsafe_function)reply {
    SveltynxPositionRequest* request = [SveltynxPositionRequest new];
    request.manager = [CLLocationManager new];
    request.manager.desiredAccuracy = Accuracy(options);
    request.manager.delegate = self;
    request.watch = watch;
    [self.positions setObject:request forKey:request.manager];
    if (watch) {
        [self removeWatch:watch];
        self.watches[watch] = request;
        double distance = Numeric(options[@"distanceInterval"], kCLDistanceFilterNone);
        request.manager.distanceFilter = distance < 0 ? kCLDistanceFilterNone : distance;
        [request.manager startUpdatingLocation];
        Reply(reply);
    } else {
        request.reply = reply;
        [request.manager requestLocation];
        __weak SveltynxPositionRequest* pending = request;
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 20 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
            SveltynxPositionRequest* active = pending;
            if (!active.reply) return;
            napi_threadsafe_function waiting = active.reply;
            active.reply = nullptr;
            [self releasePosition:active];
            Fail(waiting, @"ERR_CURRENT_LOCATION_IS_UNAVAILABLE", @"The system did not return a position in time");
        });
    }
}

- (void)releasePosition:(SveltynxPositionRequest*)request {
    request.manager.delegate = nil;
    [request.manager stopUpdatingLocation];
    [self.positions removeObjectForKey:request.manager];
}

- (void)removeWatch:(NSNumber*)watch {
    SveltynxPositionRequest* request = watch ? self.watches[watch] : nil;
    if (!request) return;
    [self.watches removeObjectForKey:watch];
    [self releasePosition:request];
}

- (void)locationManager:(CLLocationManager*)manager didUpdateLocations:(NSArray<CLLocation*>*)locations {
    SveltynxPositionRequest* request = [self.positions objectForKey:manager];
    CLLocation* position = locations.lastObject;
    if (!request || !Usable(position)) return;
    self.last = position;
    if (request.watch) Emit(self.events, @"position", @{@"id": request.watch, @"data": Position(position)});
    else if (request.reply) {
        napi_threadsafe_function reply = request.reply;
        request.reply = nullptr;
        [self releasePosition:request];
        Reply(reply, Position(position));
    }
}

- (void)locationManager:(CLLocationManager*)manager didFailWithError:(NSError*)error {
    SveltynxPositionRequest* request = [self.positions objectForKey:manager];
    bool unknown = [error.domain isEqual:kCLErrorDomain] && error.code == kCLErrorLocationUnknown;
    if (request.watch) {
        if (!unknown) Emit(self.events, @"error", @{@"id": request.watch, @"reason": error.localizedDescription});
    } else if (request.reply) {
        napi_threadsafe_function reply = request.reply;
        request.reply = nullptr;
        [self releasePosition:request];
        Fail(reply, @"ERR_CURRENT_LOCATION_IS_UNAVAILABLE", error.localizedDescription);
    }
}

- (void)geocode:(NSString*)address position:(CLLocation*)position reply:(napi_threadsafe_function)reply {
    CLGeocoder* geocoder = [CLGeocoder new];
    [self.geocoders setObject:[NSValue valueWithPointer:reply] forKey:geocoder];
    CLGeocodeCompletionHandler finish = ^(NSArray<CLPlacemark*>* places, NSError* error) {
        dispatch_async(dispatch_get_main_queue(), ^{
            NSValue* active = [self.geocoders objectForKey:geocoder];
            if (!active) return;
            [self.geocoders removeObjectForKey:geocoder];
            bool empty = [error.domain isEqual:kCLErrorDomain] &&
                (error.code == kCLErrorGeocodeFoundNoResult || error.code == kCLErrorGeocodeFoundPartialResult);
            if (error) {
                if (empty) Reply(reply, @[]);
                else Fail(reply, @"ERR_GEOCODE", error.localizedDescription);
                return;
            }
            NSMutableArray* results = [NSMutableArray array];
            for (CLPlacemark* place in places) {
                if (position) [results addObject:Address(place)];
                else if (place.location && CLLocationCoordinate2DIsValid(place.location.coordinate)) {
                    CLLocation* point = place.location;
                    [results addObject:@{@"latitude": @(point.coordinate.latitude), @"longitude": @(point.coordinate.longitude),
                        @"altitude": Finite(point.altitude, true), @"accuracy": Finite(point.horizontalAccuracy, true)}];
                }
            }
            Reply(reply, results);
        });
    };
    if (position) [geocoder reverseGeocodeLocation:position completionHandler:finish];
    else [geocoder geocodeAddressString:address completionHandler:finish];
    __weak CLGeocoder* pending = geocoder;
    __weak SveltynxLocation* owner = self;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 30 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
        SveltynxLocation* active = owner;
        CLGeocoder* geocoder = pending;
        NSValue* waiting = geocoder ? [active.geocoders objectForKey:geocoder] : nil;
        if (!waiting) return;
        [active.geocoders removeObjectForKey:geocoder];
        [geocoder cancelGeocode];
        Fail((napi_threadsafe_function)waiting.pointerValue, @"ERR_GEOCODE", @"The geocoder timed out");
    });
}

- (void)close {
    for (NSValue* value in self.permissionReplies) Closed((napi_threadsafe_function)value.pointerValue);
    [self.permissionReplies removeAllObjects];
    _authorization.delegate = nil;
    for (SveltynxPositionRequest* request in self.positions.objectEnumerator.allObjects) {
        if (request.reply) {
            Closed(request.reply);
            request.reply = nullptr;
        }
        [self releasePosition:request];
    }
    [self.watches removeAllObjects];
    for (CLGeocoder* geocoder in self.geocoders.keyEnumerator.allObjects) {
        NSValue* waiting = [self.geocoders objectForKey:geocoder];
        Closed((napi_threadsafe_function)waiting.pointerValue);
        [geocoder cancelGeocode];
    }
    [self.geocoders removeAllObjects];
    if (self.events) napi_release_threadsafe_function(self.events, napi_tsfn_abort);
    self.events = nullptr;
}
@end
#pragma clang diagnostic pop

namespace {
void HandleRequest(NSString* method, NSArray* args, napi_threadsafe_function callback) {
    if (!session) { Closed(callback); return; }
    if ([method isEqual:@"getPermissions"]) Reply(callback, Permission(session.authorization));
    else if ([method isEqual:@"requestPermissions"]) [session requestPermission:callback];
    else if ([method isEqual:@"getBackgroundPermissions"] || [method isEqual:@"requestBackgroundPermissions"] ||
             [method isEqual:@"getMotionPermissions"] || [method isEqual:@"requestMotionPermissions"]) {
        Reply(callback, UnavailablePermission());
    } else if ([method isEqual:@"lastKnown"]) {
        if (!Allowed(session.authorization.authorizationStatus)) {
            Fail(callback, @"ERR_LOCATION_UNAUTHORIZED", @"Not authorized to use location services");
            return;
        }
        auto options = Options(At(args, 0));
        auto last = session.last ?: session.authorization.location;
        double unlimited = std::numeric_limits<double>::infinity();
        bool within = Usable(last) &&
            -last.timestamp.timeIntervalSinceNow * 1000 <= Numeric(options[@"maxAge"], unlimited) &&
            last.horizontalAccuracy <= Numeric(options[@"requiredAccuracy"], unlimited);
        Reply(callback, within ? Position(last) : nil);
    } else if ([method isEqual:@"geocode"]) {
        NSString* address = [At(args, 0) isKindOfClass:NSString.class] ? At(args, 0) : nil;
        if (![address stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length) {
            Reply(callback, @[]);
        } else [session geocode:address position:nil reply:callback];
    } else if ([method isEqual:@"reverseGeocode"]) {
        CLLocationCoordinate2D point = CLLocationCoordinate2DMake(Numeric(At(args, 0), NAN), Numeric(At(args, 1), NAN));
        if (!CLLocationCoordinate2DIsValid(point)) {
            Fail(callback, @"ERR_INVALID_ARGUMENT", @"Expected valid latitude and longitude");
        } else {
            [session geocode:nil position:[[CLLocation alloc] initWithLatitude:point.latitude longitude:point.longitude]
                        reply:callback];
        }
    } else if ([method isEqual:@"unwatch"]) {
        id idValue = At(args, 0);
        if ([idValue isKindOfClass:NSNumber.class]) [session removeWatch:idValue];
        Reply(callback);
    } else if ([method isEqual:@"current"] || [method isEqual:@"watch"] || [method isEqual:@"status"]) {
        bool watch = [method isEqual:@"watch"];
        id kind = At(args, 1);
        if (watch && [kind isEqual:@"heading"]) {
            Fail(callback, @"ERR_HEADING_UNAVAILABLE", @"Compass heading is unavailable on macOS");
            return;
        }
        if (watch && [kind isEqual:@"motion"]) {
            Fail(callback, @"ERR_MOTION_ACTIVITY_UNAVAILABLE", @"Motion activity is unavailable on macOS");
            return;
        }
        id idValue = At(args, 0);
        if (watch && (![idValue isKindOfClass:NSNumber.class] || ![kind isEqual:@"position"])) {
            Fail(callback, @"ERR_INVALID_ARGUMENT", @"Expected a position watch ID");
            return;
        }
        SveltynxLocation* active = session;
        dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
            BOOL enabled = CLLocationManager.locationServicesEnabled;
            dispatch_async(dispatch_get_main_queue(), ^{
                if (active != session) Closed(callback);
                else if ([method isEqual:@"status"]) Reply(callback, @{
                    @"locationServicesEnabled": @(enabled), @"backgroundModeEnabled": @NO});
                else if (!enabled) Fail(callback, @"ERR_LOCATION_SETTINGS_UNSATISFIED", @"Location Services are off");
                else if (!Allowed(active.authorization.authorizationStatus)) {
                    Fail(callback, @"ERR_LOCATION_UNAUTHORIZED", @"Not authorized to use location services");
                } else [active position:Options(At(args, watch ? 2 : 0)) watch:watch ? idValue : nil reply:callback];
            });
        });
    } else Fail(callback, @"ERR_METHOD_MISSING", @"Unknown macOS Location method");
}
}  // namespace

napi_value LocationRequest(napi_env env, napi_callback_info info) {
    using namespace sveltynx::desktop;
    NSView* view;
    NSDictionary* options;
    napi_threadsafe_function callback;
    if (!ReadWindowRequest(env, info, "Sveltynx Location", view, options, callback)) return nullptr;
    dispatch_async(dispatch_get_main_queue(), ^{
        NSString* method = StringOption(options, @"method");
        NSArray* args = [options[@"args"] isKindOfClass:NSArray.class] ? options[@"args"] : @[];
        HandleRequest(method, args, callback);
    });
    return nullptr;
}

napi_value LocationEvents(napi_env env, napi_callback_info info) {
    using namespace sveltynx::desktop;
    size_t count = 1;
    napi_value args[1];
    napi_valuetype type;
    if (napi_get_cb_info(env, info, &count, args, nullptr, nullptr) != napi_ok || count != 1 ||
        napi_typeof(env, args[0], &type) != napi_ok || (type != napi_null && type != napi_function)) {
        napi_throw_type_error(env, nullptr, "Expected a Location event callback or null");
        return nullptr;
    }
    napi_threadsafe_function events = nullptr;
    if (type == napi_function && !ReadReply(env, args[0], "Sveltynx Location events", events)) return nullptr;
    dispatch_async(dispatch_get_main_queue(), ^{
        [session close];
        session = nil;
        if (events) {
            session = [SveltynxLocation new];
            session.events = events;
        }
    });
    return nullptr;
}
