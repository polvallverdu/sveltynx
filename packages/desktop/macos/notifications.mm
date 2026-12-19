#import <UserNotifications/UserNotifications.h>

#include "window-request.h"

#include <cmath>

namespace {
using sveltynx::desktop::FinishJSON;
using sveltynx::desktop::StringOption;

NSString* const dataKey = @"sveltynx.data";
NSString* const imageIdentifier = @"sveltynx.image";

void Reply(napi_threadsafe_function callback, id value = nil) {
    FinishJSON(callback, @{@"value": value ?: NSNull.null});
}

void Fail(napi_threadsafe_function callback, NSString* code, NSString* message) {
    FinishJSON(callback, @{@"error": @{@"code": code, @"message": message}});
}

void BadSchedule(napi_threadsafe_function callback, NSString* message) {
    Fail(callback, @"ERR_NOTIFICATIONS_FAILED_TO_SCHEDULE", message);
}

NSDictionary* Options(id value) { return [value isKindOfClass:NSDictionary.class] ? value : @{}; }
id At(NSArray* args, NSUInteger index) { return index < args.count ? args[index] : nil; }

NSNumber* Number(id value) { return [value isKindOfClass:NSNumber.class] && std::isfinite([value doubleValue]) ? value : nil; }
bool Enabled(NSDictionary* options, NSString* key) { return Number(options[key]).boolValue; }

id Setting(UNNotificationSetting setting) {
    return setting == UNNotificationSettingNotSupported ? (id)NSNull.null : @(setting == UNNotificationSettingEnabled);
}

NSDictionary* Permission(UNNotificationSettings* settings) {
    UNAuthorizationStatus status = settings.authorizationStatus;
    BOOL granted = status == UNAuthorizationStatusAuthorized || status == UNAuthorizationStatusProvisional;
    BOOL canAskAgain = status != UNAuthorizationStatusDenied;
    int previews = 0;
    if (settings.showPreviewsSetting == UNShowPreviewsSettingAlways) previews = 1;
    if (settings.showPreviewsSetting == UNShowPreviewsSettingWhenAuthenticated) previews = 2;
    return @{@"status": granted ? @"granted" : canAskAgain ? @"undetermined" : @"denied", @"granted": @(granted),
        @"canAskAgain": @(canAskAgain), @"expires": @"never",
        @"macos": @{@"status": @(status), @"allowsDisplayInNotificationCenter": Setting(settings.notificationCenterSetting),
            @"allowsDisplayOnLockScreen": Setting(settings.lockScreenSetting), @"allowsAlert": Setting(settings.alertSetting),
            @"allowsBadge": Setting(settings.badgeSetting), @"allowsSound": Setting(settings.soundSetting),
            @"allowsCriticalAlerts": Setting(settings.criticalAlertSetting), @"alertStyle": @(settings.alertStyle),
            @"allowsPreviews": @(previews), @"providesAppNotificationSettings": @(settings.providesAppNotificationSettings)}};
}

UNAuthorizationOptions AuthorizationOptions(NSDictionary* options) {
    UNAuthorizationOptions flags = 0;
    if (Enabled(options, @"allowAlert")) flags |= UNAuthorizationOptionAlert;
    if (Enabled(options, @"allowBadge")) flags |= UNAuthorizationOptionBadge;
    if (Enabled(options, @"allowSound")) flags |= UNAuthorizationOptionSound;
    if (Enabled(options, @"allowCriticalAlerts")) flags |= UNAuthorizationOptionCriticalAlert;
    if (Enabled(options, @"provideAppNotificationSettings")) flags |= UNAuthorizationOptionProvidesAppNotificationSettings;
    if (Enabled(options, @"allowProvisional")) flags |= UNAuthorizationOptionProvisional;
    return flags;
}

struct ParsedTrigger {
    UNNotificationTrigger* trigger = nil;
    NSString* error = nil;
    bool past = false;
};

ParsedTrigger Trigger(NSDictionary* options) {
    NSString* type = StringOption(options, @"type");
    if (!options.count || [type isEqual:@"channel"]) return {};
    if ([type isEqual:@"date"] || [type isEqual:@"timeInterval"]) {
        bool absolute = [type isEqual:@"date"];
        NSNumber* supplied = Number(options[absolute ? @"timestamp" : @"seconds"]);
        if (!supplied) return {.error = @"Expected a finite time for the notification"};
        double seconds = supplied.doubleValue;
        if (absolute) {
            seconds = seconds / 1000 - NSDate.date.timeIntervalSince1970;
            if (seconds <= 0) return {.past = true};
        }
        bool repeats = !absolute && Enabled(options, @"repeats");
        if (repeats && seconds < 60) return {.error = @"Repeating notifications require at least 60 seconds"};
        return {.trigger = [UNTimeIntervalNotificationTrigger triggerWithTimeInterval:fmax(0.001, seconds) repeats:repeats]};
    }
    NSDateComponents* components = [NSDateComponents new];
    bool repeats = true;
    if ([type isEqual:@"calendar"]) {
        components.calendar = [NSCalendar calendarWithIdentifier:NSCalendarIdentifierISO8601];
        NSString* zone = StringOption(options, @"timezone");
        if (zone) {
            components.timeZone = [NSTimeZone timeZoneWithName:zone];
            if (!components.timeZone) return {.error = @"Unrecognized notification time zone"};
        }
        const struct { NSString* name; NSCalendarUnit unit; } units[] = {
            {@"year", NSCalendarUnitYear}, {@"month", NSCalendarUnitMonth}, {@"day", NSCalendarUnitDay},
            {@"hour", NSCalendarUnitHour}, {@"minute", NSCalendarUnitMinute}, {@"second", NSCalendarUnitSecond},
            {@"weekday", NSCalendarUnitWeekday}, {@"weekOfMonth", NSCalendarUnitWeekOfMonth},
            {@"weekOfYear", NSCalendarUnitWeekOfYear}, {@"weekdayOrdinal", NSCalendarUnitWeekdayOrdinal},
        };
        for (const auto& field : units) {
            NSNumber* value = Number(options[field.name]);
            if (value) [components setValue:value.integerValue forComponent:field.unit];
        }
        repeats = Enabled(options, @"repeats");
    } else {
        bool yearly = [type isEqual:@"yearly"];
        if (yearly) components.month = Number(options[@"month"]).integerValue + 1;
        if (yearly || [type isEqual:@"monthly"]) components.day = Number(options[@"day"]).integerValue;
        else if ([type isEqual:@"weekly"]) components.weekday = Number(options[@"weekday"]).integerValue;
        else if (![type isEqual:@"daily"]) return {.error = @"Unsupported notification trigger"};
        components.hour = Number(options[@"hour"]).integerValue;
        components.minute = Number(options[@"minute"]).integerValue;
    }
    return {.trigger = [UNCalendarNotificationTrigger triggerWithDateMatchingComponents:components repeats:repeats]};
}

UNNotificationSound* Sound(id value) {
    if ([value isKindOfClass:NSNumber.class]) return [value boolValue] ? UNNotificationSound.defaultSound : nil;
    NSString* name = [value isKindOfClass:NSString.class] ? value : nil;
    if ([name isEqual:@"defaultCritical"]) return UNNotificationSound.defaultCriticalSound;
    if (!name || [name isEqual:@"default"] || [name isEqual:@"defaultRingtone"]) return UNNotificationSound.defaultSound;
    return [UNNotificationSound soundNamed:name];
}

UNMutableNotificationContent* Content(NSDictionary* options) {
    UNMutableNotificationContent* content = [UNMutableNotificationContent new];
    content.title = StringOption(options, @"title") ?: @"";
    content.subtitle = StringOption(options, @"subtitle") ?: @"";
    content.body = StringOption(options, @"body") ?: @"";
    content.badge = Number(options[@"badge"]);
    content.categoryIdentifier = StringOption(options, @"categoryIdentifier") ?: @"";
    content.threadIdentifier = StringOption(options, @"threadIdentifier") ?: @"";
    NSString* data = StringOption(options, @"dataString");
    if (data) content.userInfo = @{dataKey: data};
    content.sound = Sound(options[@"sound"]);
    if (@available(macOS 12.0, *)) {
        NSString* level = StringOption(options, @"interruptionLevel");
        if ([level isEqual:@"passive"]) content.interruptionLevel = UNNotificationInterruptionLevelPassive;
        else if ([level isEqual:@"timeSensitive"]) content.interruptionLevel = UNNotificationInterruptionLevelTimeSensitive;
        else if ([level isEqual:@"critical"]) content.interruptionLevel = UNNotificationInterruptionLevelCritical;
    }
    return content;
}

bool Attach(UNMutableNotificationContent* content, NSDictionary* options, NSURL** directory, NSError** error) {
    NSArray* items = [options[@"attachments"] isKindOfClass:NSArray.class] ? options[@"attachments"] : @[];
    NSString* image = StringOption(options, @"image");
    if (image) items = [@[@{@"url": image, @"identifier": imageIdentifier}] arrayByAddingObjectsFromArray:items];
    if (!items.count) return true;
    NSFileManager* files = NSFileManager.defaultManager;
    *directory = [files.temporaryDirectory URLByAppendingPathComponent:NSUUID.UUID.UUIDString isDirectory:YES];
    if (![files createDirectoryAtURL:*directory withIntermediateDirectories:NO attributes:nil error:error]) return false;
    NSMutableArray* attachments = [NSMutableArray array];
    for (NSDictionary* item in items) {
        NSURL* file = [NSURL fileURLWithPath:StringOption(item, @"url")];
        NSURL* copy = [*directory URLByAppendingPathComponent:NSUUID.UUID.UUIDString];
        if (file.pathExtension.length) copy = [copy URLByAppendingPathExtension:file.pathExtension];
        if (![files copyItemAtURL:file toURL:copy error:error]) return false;
        NSMutableDictionary* settings = [NSMutableDictionary dictionary];
        if (StringOption(item, @"typeHint")) settings[UNNotificationAttachmentOptionsTypeHintKey] = item[@"typeHint"];
        if (Number(item[@"hideThumbnail"])) settings[UNNotificationAttachmentOptionsThumbnailHiddenKey] = item[@"hideThumbnail"];
        if (Number(item[@"thumbnailTime"])) settings[UNNotificationAttachmentOptionsThumbnailTimeKey] = item[@"thumbnailTime"];
        NSDictionary* area = Options(item[@"thumbnailClipArea"]);
        if (area.count) {
            CGRect rect = CGRectMake(Number(area[@"x"]).doubleValue, Number(area[@"y"]).doubleValue,
                Number(area[@"width"]).doubleValue, Number(area[@"height"]).doubleValue);
            settings[UNNotificationAttachmentOptionsThumbnailClippingRectKey] = CFBridgingRelease(CGRectCreateDictionaryRepresentation(rect));
        }
        UNNotificationAttachment* attachment = [UNNotificationAttachment attachmentWithIdentifier:StringOption(item, @"identifier") ?: @""
            URL:copy options:settings error:error];
        if (!attachment) return false;
        [attachments addObject:attachment];
    }
    content.attachments = attachments;
    return true;
}

id ExportTrigger(UNNotificationTrigger* trigger) {
    if (!trigger) return NSNull.null;
    if ([trigger isKindOfClass:UNTimeIntervalNotificationTrigger.class]) {
        auto* interval = (UNTimeIntervalNotificationTrigger*)trigger;
        return @{@"type": @"timeInterval", @"repeats": @(interval.repeats), @"seconds": @(interval.timeInterval)};
    }
    if ([trigger isKindOfClass:UNCalendarNotificationTrigger.class]) {
        auto* calendar = (UNCalendarNotificationTrigger*)trigger;
        NSDateComponents* date = calendar.dateComponents;
        NSMutableDictionary* parts = [@{@"isLeapMonth": @(date.leapMonth)} mutableCopy];
        const struct { NSString* name; NSInteger value; } fields[] = {
            {@"era", date.era}, {@"year", date.year}, {@"month", date.month}, {@"day", date.day},
            {@"hour", date.hour}, {@"minute", date.minute}, {@"second", date.second}, {@"weekday", date.weekday},
            {@"weekdayOrdinal", date.weekdayOrdinal}, {@"quarter", date.quarter}, {@"weekOfMonth", date.weekOfMonth},
            {@"weekOfYear", date.weekOfYear}, {@"yearForWeekOfYear", date.yearForWeekOfYear}, {@"nanosecond", date.nanosecond},
        };
        for (const auto& field : fields) if (field.value != NSDateComponentUndefined) parts[field.name] = @(field.value);
        if (date.timeZone) parts[@"timeZone"] = date.timeZone.name;
        return @{@"type": @"calendar", @"repeats": @(calendar.repeats), @"dateComponents": parts};
    }
    return @{@"type": @"unknown"};
}

id TextOrNull(NSString* text) { return text.length ? (id)text : NSNull.null; }

NSDictionary* ExportRequest(UNNotificationRequest* request) {
    UNNotificationContent* content = request.content;
    NSString* level = @"active";
    if (@available(macOS 12.0, *)) {
        switch (content.interruptionLevel) {
            case UNNotificationInterruptionLevelPassive: level = @"passive"; break;
            case UNNotificationInterruptionLevelTimeSensitive: level = @"timeSensitive"; break;
            case UNNotificationInterruptionLevelCritical: level = @"critical"; break;
            default: break;
        }
    }
    id sound = NSNull.null;
    if (content.sound) {
        if ([content.sound isEqual:UNNotificationSound.defaultSound]) sound = @"default";
        else if ([content.sound isEqual:UNNotificationSound.defaultCriticalSound]) sound = @"defaultCritical";
        else sound = @"custom";
    }
    NSString* image = nil;
    NSMutableArray* attachments = [NSMutableArray array];
    for (UNNotificationAttachment* attachment in content.attachments) {
        if ([attachment.identifier isEqual:imageIdentifier]) image = attachment.URL.absoluteString;
        else [attachments addObject:@{@"identifier": attachment.identifier, @"type": attachment.type,
            @"url": attachment.URL.absoluteString}];
    }
    return @{@"identifier": request.identifier, @"trigger": ExportTrigger(request.trigger),
        @"content": @{@"title": TextOrNull(content.title), @"subtitle": TextOrNull(content.subtitle),
            @"body": TextOrNull(content.body), @"badge": content.badge ?: (id)NSNull.null, @"sound": sound,
            @"launchImageName": NSNull.null, @"categoryIdentifier": TextOrNull(content.categoryIdentifier),
            @"threadIdentifier": TextOrNull(content.threadIdentifier), @"image": TextOrNull(image), @"attachments": attachments,
            @"interruptionLevel": level, @"dataString": TextOrNull(StringOption(content.userInfo, dataKey))}};
}

NSDictionary* ExportNotification(UNNotification* notification) {
    return @{@"request": ExportRequest(notification.request), @"date": @(notification.date.timeIntervalSince1970 * 1000)};
}
}  // namespace

namespace {
UNNotificationPresentationOptions Presentation(NSDictionary* options) {
    UNNotificationPresentationOptions flags = 0;
    bool alert = Enabled(options, @"shouldShowAlert");
    if (alert || Enabled(options, @"shouldShowBanner")) flags |= UNNotificationPresentationOptionBanner;
    if (alert || Enabled(options, @"shouldShowList")) flags |= UNNotificationPresentationOptionList;
    if (Enabled(options, @"shouldPlaySound")) flags |= UNNotificationPresentationOptionSound;
    if (Enabled(options, @"shouldSetBadge")) flags |= UNNotificationPresentationOptionBadge;
    return flags;
}

constexpr UNNotificationPresentationOptions defaultPresentation = UNNotificationPresentationOptionBanner |
    UNNotificationPresentationOptionList | UNNotificationPresentationOptionSound | UNNotificationPresentationOptionBadge;

UNNotificationCategory* Category(NSString* identifier, id actionList, NSDictionary* options) {
    if (!identifier.length || ![actionList isKindOfClass:NSArray.class]) return nil;
    NSMutableArray* actions = [NSMutableArray array];
    for (id input in (NSArray*)actionList) {
        NSDictionary* action = Options(input);
        NSString* idValue = StringOption(action, @"identifier");
        NSString* title = StringOption(action, @"buttonTitle");
        if (!idValue.length || !title) return nil;
        NSDictionary* settings = Options(action[@"options"]);
        UNNotificationActionOptions flags = 0;
        if (!Number(settings[@"opensAppToForeground"]) || Enabled(settings, @"opensAppToForeground")) {
            flags |= UNNotificationActionOptionForeground;
        }
        if (Enabled(settings, @"isAuthenticationRequired")) flags |= UNNotificationActionOptionAuthenticationRequired;
        if (Enabled(settings, @"isDestructive")) flags |= UNNotificationActionOptionDestructive;
        if ([action[@"textInput"] isKindOfClass:NSDictionary.class]) {
            NSDictionary* field = action[@"textInput"];
            [actions addObject:[UNTextInputNotificationAction actionWithIdentifier:idValue title:title options:flags
                textInputButtonTitle:StringOption(field, @"submitButtonTitle") ?: @""
                textInputPlaceholder:StringOption(field, @"placeholder") ?: @""]];
        } else [actions addObject:[UNNotificationAction actionWithIdentifier:idValue title:title options:flags]];
    }
    UNNotificationCategoryOptions flags = 0;
    if (Enabled(options, @"customDismissAction")) flags |= UNNotificationCategoryOptionCustomDismissAction;
    if (Enabled(options, @"showTitle")) flags |= UNNotificationCategoryOptionHiddenPreviewsShowTitle;
    if (Enabled(options, @"showSubtitle")) flags |= UNNotificationCategoryOptionHiddenPreviewsShowSubtitle;
    NSArray* intents = [options[@"intentIdentifiers"] isKindOfClass:NSArray.class] ? options[@"intentIdentifiers"] : @[];
    for (id intent in intents) if (![intent isKindOfClass:NSString.class]) return nil;
    return [UNNotificationCategory categoryWithIdentifier:identifier actions:actions intentIdentifiers:intents options:flags];
}

NSDictionary* ExportCategory(UNNotificationCategory* category) {
    NSMutableArray* actions = [NSMutableArray array];
    for (UNNotificationAction* action in category.actions) {
        NSMutableDictionary* item = [@{@"identifier": action.identifier, @"buttonTitle": action.title,
            @"options": @{@"isDestructive": @((bool)(action.options & UNNotificationActionOptionDestructive)),
                @"isAuthenticationRequired": @((bool)(action.options & UNNotificationActionOptionAuthenticationRequired)),
                @"opensAppToForeground": @((bool)(action.options & UNNotificationActionOptionForeground))}} mutableCopy];
        if ([action isKindOfClass:UNTextInputNotificationAction.class]) {
            auto* field = (UNTextInputNotificationAction*)action;
            item[@"textInput"] = @{@"submitButtonTitle": field.textInputButtonTitle, @"placeholder": field.textInputPlaceholder};
        }
        [actions addObject:item];
    }
    return @{@"identifier": category.identifier, @"actions": actions,
        @"options": @{@"intentIdentifiers": category.intentIdentifiers,
            @"customDismissAction": @((bool)(category.options & UNNotificationCategoryOptionCustomDismissAction)),
            @"showTitle": @((bool)(category.options & UNNotificationCategoryOptionHiddenPreviewsShowTitle)),
            @"showSubtitle": @((bool)(category.options & UNNotificationCategoryOptionHiddenPreviewsShowSubtitle))}};
}
}  // namespace

@interface SveltynxNotificationQuestion : NSObject
@property(nonatomic, copy) void (^answer)(UNNotificationPresentationOptions);
@end
@implementation SveltynxNotificationQuestion
@end

@interface SveltynxNotificationInbox : NSObject <UNUserNotificationCenterDelegate>
@property(nonatomic) napi_threadsafe_function events;
@property(nonatomic) BOOL listeningForResponses;
@property(nonatomic) BOOL hasHandler;
@property(nonatomic) BOOL handlingConfigured;
@property(nonatomic) NSDictionary* lastResponse;
@property(nonatomic) NSMutableArray<NSDictionary*>* unheard;
@property(nonatomic) NSMutableDictionary<NSString*, SveltynxNotificationQuestion*>* questions;
@property(nonatomic) NSMutableSet<UNNotificationCategory*>* categories;
- (void)observe:(NSString*)event enabled:(BOOL)enabled;
- (void)emit:(NSString*)name data:(NSDictionary*)data;
- (void)detach;
@end

@implementation SveltynxNotificationInbox
- (instancetype)init {
    if (self = [super init]) {
        self.unheard = [NSMutableArray array];
        self.questions = [NSMutableDictionary dictionary];
    }
    return self;
}

- (void)emit:(NSString*)name data:(NSDictionary*)data {
    if (!self.events) return;
    NSData* json = [NSJSONSerialization dataWithJSONObject:@{@"name": name, @"data": data} options:0 error:nil];
    if (!json) return;
    NSString* encoded = [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding];
    auto event = std::make_unique<sveltynx::desktop::Result>();
    event->error = false;
    event->value = encoded.UTF8String ?: "";
    if (napi_call_threadsafe_function(self.events, event.get(), napi_tsfn_nonblocking) == napi_ok) event.release();
}

- (void)observe:(NSString*)event enabled:(BOOL)enabled {
    if ([event isEqual:@"handle"]) {
        self.handlingConfigured = YES;
        self.hasHandler = enabled;
    }
    if ([event isEqual:@"responseSnapshot"] && enabled) {
        [self emit:@"responseSnapshot" data:@{@"response": self.lastResponse ?: (id)NSNull.null}];
    }
    if ([event isEqual:@"response"]) {
        self.listeningForResponses = enabled;
        if (!enabled) return;
        for (NSDictionary* response in self.unheard) [self emit:@"response" data:response];
        [self.unheard removeAllObjects];
    }
}

- (void)detach {
    for (SveltynxNotificationQuestion* question in self.questions.allValues) question.answer(defaultPresentation);
    [self.questions removeAllObjects];
    if (self.events) napi_release_threadsafe_function(self.events, napi_tsfn_abort);
    self.events = nullptr;
    self.listeningForResponses = NO;
    self.hasHandler = NO;
    self.handlingConfigured = NO;
}

- (void)userNotificationCenter:(UNUserNotificationCenter*)center willPresentNotification:(UNNotification*)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions))answer {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (!self.events) { answer(defaultPresentation); return; }
        NSDictionary* value = ExportNotification(notification);
        [self emit:@"received" data:value];
        if (!self.hasHandler) {
            answer(self.handlingConfigured ? 0 : defaultPresentation);
            return;
        }
        NSString* identifier = notification.request.identifier;
        SveltynxNotificationQuestion* previous = self.questions[identifier];
        if (previous) previous.answer(0);
        SveltynxNotificationQuestion* question = [SveltynxNotificationQuestion new];
        question.answer = answer;
        self.questions[identifier] = question;
        NSDictionary* pending = @{@"id": identifier, @"notification": value};
        [self emit:@"handle" data:pending];
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 3 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{
            if (self.questions[identifier] != question) return;
            [self.questions removeObjectForKey:identifier];
            question.answer(defaultPresentation);
            [self emit:@"handleTimeout" data:pending];
        });
    });
}

- (void)userNotificationCenter:(UNUserNotificationCenter*)center didReceiveNotificationResponse:(UNNotificationResponse*)response
         withCompletionHandler:(void (^)(void))done {
    dispatch_async(dispatch_get_main_queue(), ^{
        NSString* action = response.actionIdentifier;
        if ([action isEqual:UNNotificationDefaultActionIdentifier]) action = @"expo.modules.notifications.actions.DEFAULT";
        NSMutableDictionary* value = [@{@"actionIdentifier": action, @"notification": ExportNotification(response.notification)} mutableCopy];
        if ([response isKindOfClass:UNTextInputNotificationResponse.class]) {
            value[@"userText"] = ((UNTextInputNotificationResponse*)response).userText;
        }
        self.lastResponse = value;
        [self emit:@"responseSnapshot" data:@{@"response": value}];
        if (self.listeningForResponses) [self emit:@"response" data:value];
        else [self.unheard addObject:value];
        done();
    });
}
@end

namespace {
SveltynxNotificationInbox* inbox;

void ConfigureCenter() {
    if (inbox) return;
    inbox = [SveltynxNotificationInbox new];
    UNUserNotificationCenter.currentNotificationCenter.delegate = inbox;
}

void GetPermission(UNUserNotificationCenter* center, napi_threadsafe_function callback) {
    [center getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings* settings) {
        Reply(callback, Permission(settings));
    }];
}

void Categories(UNUserNotificationCenter* center, NSString* method, NSArray* args, napi_threadsafe_function callback) {
    void (^apply)(void) = ^{
        NSMutableSet* categories = inbox.categories;
        if ([method isEqual:@"categories"]) {
            NSMutableArray* values = [NSMutableArray array];
            for (UNNotificationCategory* category in categories) [values addObject:ExportCategory(category)];
            Reply(callback, values);
            return;
        }
        NSString* identifier = [At(args, 0) isKindOfClass:NSString.class] ? At(args, 0) : nil;
        bool create = [method isEqual:@"setCategory"];
        UNNotificationCategory* replacement = create ? Category(identifier, At(args, 1), Options(At(args, 2))) : nil;
        if (!identifier.length || (create && !replacement)) {
            Fail(callback, @"ERR_INVALID_ARGUMENT", @"Expected a notification category identifier and valid actions");
            return;
        }
        UNNotificationCategory* previous = nil;
        for (UNNotificationCategory* item in categories) {
            if ([item.identifier isEqual:identifier]) { previous = item; break; }
        }
        if (previous) [categories removeObject:previous];
        if (replacement) [categories addObject:replacement];
        if (previous || replacement) [center setNotificationCategories:[categories copy]];
        Reply(callback, replacement ? ExportCategory(replacement) : @(previous != nil));
    };
    if (inbox.categories) { apply(); return; }
    [center getNotificationCategoriesWithCompletionHandler:^(NSSet<UNNotificationCategory*>* categories) {
        dispatch_async(dispatch_get_main_queue(), ^{
            if (!inbox.categories) inbox.categories = [categories mutableCopy] ?: [NSMutableSet set];
            apply();
        });
    }];
}

void HandleRequest(NSString* method, NSArray* args, napi_threadsafe_function callback) {
    ConfigureCenter();
    UNUserNotificationCenter* center = UNUserNotificationCenter.currentNotificationCenter;
    if ([method isEqual:@"getPermissions"]) GetPermission(center, callback);
    else if ([method isEqual:@"requestPermissions"]) {
        [center requestAuthorizationWithOptions:AuthorizationOptions(Options(At(args, 0))) completionHandler:^(BOOL granted, NSError* error) {
            if (error && !([error.domain isEqual:UNErrorDomain] && error.code == UNErrorCodeNotificationsNotAllowed)) {
                Fail(callback, @"ERR_NOTIFICATION_PERMISSION", error.localizedDescription);
            } else GetPermission(center, callback);
        }];
    } else if ([method isEqual:@"schedule"] || [method isEqual:@"nextDate"]) {
        bool schedule = [method isEqual:@"schedule"];
        ParsedTrigger parsed = Trigger(Options(At(args, schedule ? 2 : 0)));
        if (parsed.error) { BadSchedule(callback, parsed.error); return; }
        if (!schedule) {
            NSDate* date = nil;
            if ([parsed.trigger isKindOfClass:UNCalendarNotificationTrigger.class]) {
                date = [(UNCalendarNotificationTrigger*)parsed.trigger nextTriggerDate];
            } else if ([parsed.trigger isKindOfClass:UNTimeIntervalNotificationTrigger.class]) {
                date = [(UNTimeIntervalNotificationTrigger*)parsed.trigger nextTriggerDate];
            }
            Reply(callback, date ? @(date.timeIntervalSince1970 * 1000) : nil);
            return;
        }
        NSString* identifier = [At(args, 0) isKindOfClass:NSString.class] ? At(args, 0) : NSUUID.UUID.UUIDString;
        if (!identifier.length) { BadSchedule(callback, @"Expected a nonempty notification identifier"); return; }
        if (parsed.past) {
            [center removePendingNotificationRequestsWithIdentifiers:@[identifier]];
            Reply(callback, identifier);
            return;
        }
        NSDictionary* options = Options(At(args, 1));
        UNMutableNotificationContent* content = Content(options);
        NSURL* staging = nil;
        NSError* attachmentError = nil;
        if (!Attach(content, options, &staging, &attachmentError)) {
            if (staging) [NSFileManager.defaultManager removeItemAtURL:staging error:nil];
            BadSchedule(callback, attachmentError.localizedDescription ?: @"The notification attachment could not be staged");
            return;
        }
        UNNotificationRequest* request = [UNNotificationRequest requestWithIdentifier:identifier content:content trigger:parsed.trigger];
        [center addNotificationRequest:request withCompletionHandler:^(NSError* error) {
            if (staging) [NSFileManager.defaultManager removeItemAtURL:staging error:nil];
            if (error) BadSchedule(callback, error.localizedDescription);
            else Reply(callback, identifier);
        }];
    } else if ([method isEqual:@"scheduled"]) {
        [center getPendingNotificationRequestsWithCompletionHandler:^(NSArray<UNNotificationRequest*>* requests) {
            NSMutableArray* result = [NSMutableArray array];
            for (UNNotificationRequest* request in requests) [result addObject:ExportRequest(request)];
            Reply(callback, result);
        }];
    } else if ([method isEqual:@"presented"]) {
        [center getDeliveredNotificationsWithCompletionHandler:^(NSArray<UNNotification*>* items) {
            NSMutableArray* result = [NSMutableArray array];
            for (UNNotification* item in items) [result addObject:ExportNotification(item)];
            Reply(callback, result);
        }];
    } else if ([method isEqual:@"cancel"] || [method isEqual:@"dismiss"]) {
        NSString* identifier = [At(args, 0) isKindOfClass:NSString.class] ? At(args, 0) : nil;
        if (!identifier.length) { Fail(callback, @"ERR_INVALID_ARGUMENT", @"Expected a notification identifier"); return; }
        if ([method isEqual:@"cancel"]) [center removePendingNotificationRequestsWithIdentifiers:@[identifier]];
        else [center removeDeliveredNotificationsWithIdentifiers:@[identifier]];
        Reply(callback);
    } else if ([method isEqual:@"cancelAll"] || [method isEqual:@"dismissAll"]) {
        if ([method isEqual:@"cancelAll"]) [center removeAllPendingNotificationRequests];
        else [center removeAllDeliveredNotifications];
        Reply(callback);
    } else if ([method isEqual:@"categories"] || [method isEqual:@"setCategory"] || [method isEqual:@"deleteCategory"]) {
        Categories(center, method, args, callback);
    } else if ([method isEqual:@"getBadge"]) {
        Reply(callback, @(NSApp.dockTile.badgeLabel.integerValue));
    } else if ([method isEqual:@"setBadge"]) {
        NSNumber* count = Number(At(args, 0));
        if (!count || count.doubleValue < 0 || count.doubleValue > INT_MAX || count.intValue != count.doubleValue) {
            Fail(callback, @"ERR_INVALID_ARGUMENT", @"Expected a nonnegative integer badge count");
            return;
        }
        [center getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings* settings) {
            if (settings.badgeSetting != UNNotificationSettingEnabled) { Reply(callback, @NO); return; }
            dispatch_async(dispatch_get_main_queue(), ^{
                NSApp.dockTile.badgeLabel = count.intValue ? count.stringValue : nil;
                Reply(callback, @YES);
            });
        }];
    } else if ([method isEqual:@"$observe"]) {
        NSString* event = [At(args, 0) isKindOfClass:NSString.class] ? At(args, 0) : nil;
        [inbox observe:event enabled:Number(At(args, 1)).boolValue];
        Reply(callback);
    } else if ([method isEqual:@"handle"]) {
        NSString* identifier = [At(args, 0) isKindOfClass:NSString.class] ? At(args, 0) : nil;
        SveltynxNotificationQuestion* question = identifier ? inbox.questions[identifier] : nil;
        if (!question) { Fail(callback, @"ERR_NOTIFICATION_HANDLED", @"The notification was already handled"); return; }
        [inbox.questions removeObjectForKey:identifier];
        question.answer(Presentation(Options(At(args, 1))));
        Reply(callback);
    } else if ([method isEqual:@"lastResponse"]) Reply(callback, inbox.lastResponse);
    else if ([method isEqual:@"clearResponse"]) {
        inbox.lastResponse = nil;
        [inbox.unheard removeAllObjects];
        Reply(callback);
    } else if ([method isEqual:@"pushToken"] || [method isEqual:@"unregister"]) {
        Fail(callback, @"ERR_NOTIFICATIONS_PUSH_UNAVAILABLE", @"Push notifications are unavailable in this host");
    } else Fail(callback, @"ERR_METHOD_MISSING", @"Unknown macOS Notifications method");
}
}  // namespace

napi_value InitializeNotifications(napi_env, napi_callback_info) {
    dispatch_async(dispatch_get_main_queue(), ^{ ConfigureCenter(); });
    return nullptr;
}

napi_value NotificationRequest(napi_env env, napi_callback_info info) {
    using namespace sveltynx::desktop;
    NSView* view;
    NSDictionary* options;
    napi_threadsafe_function callback;
    if (!ReadWindowRequest(env, info, "Sveltynx Notifications", view, options, callback)) return nullptr;
    dispatch_async(dispatch_get_main_queue(), ^{
        NSString* method = StringOption(options, @"method");
        NSArray* args = [options[@"args"] isKindOfClass:NSArray.class] ? options[@"args"] : @[];
        HandleRequest(method, args, callback);
    });
    return nullptr;
}

napi_value NotificationEvents(napi_env env, napi_callback_info info) {
    using namespace sveltynx::desktop;
    size_t count = 1;
    napi_value args[1];
    napi_valuetype type;
    if (napi_get_cb_info(env, info, &count, args, nullptr, nullptr) != napi_ok || count != 1 ||
        napi_typeof(env, args[0], &type) != napi_ok || (type != napi_null && type != napi_function)) {
        napi_throw_type_error(env, nullptr, "Expected a Notifications event callback or null");
        return nullptr;
    }
    napi_threadsafe_function events = nullptr;
    if (type == napi_function && !ReadReply(env, args[0], "Sveltynx Notifications events", events)) return nullptr;
    dispatch_async(dispatch_get_main_queue(), ^{
        ConfigureCenter();
        [inbox detach];
        inbox.events = events;
    });
    return nullptr;
}
