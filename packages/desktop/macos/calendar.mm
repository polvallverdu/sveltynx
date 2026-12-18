#import <EventKit/EventKit.h>

#include "window-request.h"

namespace {
using sveltynx::desktop::FinishJSON;
using sveltynx::desktop::StringOption;

EKEventStore* EventStore() {
    // EventKit objects are used on the AppKit main queue.
    static EKEventStore* store = [[EKEventStore alloc] init];
    return store;
}

void Reply(napi_threadsafe_function callback, id value) {
    FinishJSON(callback, @{@"value": value ?: NSNull.null});
}

void Fail(napi_threadsafe_function callback, NSString* code, NSString* message) {
    FinishJSON(callback, @{@"error": @{@"code": code, @"message": message}});
}

bool HasAccess(EKAuthorizationStatus status) {
    return status == EKAuthorizationStatusFullAccess;
}

bool RequireAccess(EKEntityType type, napi_threadsafe_function callback) {
    if (HasAccess([EKEventStore authorizationStatusForEntityType:type])) return true;
    Fail(callback, @"ERR_CALENDAR_PERMISSION", type == EKEntityTypeEvent
         ? @"Calendar permission is required" : @"Reminders permission is required");
    return false;
}

void Permission(EKEntityType type, napi_threadsafe_function callback) {
    EKAuthorizationStatus status = [EKEventStore authorizationStatusForEntityType:type];
    BOOL granted = HasAccess(status);
    BOOL canAsk = status == EKAuthorizationStatusNotDetermined;
    if (@available(macOS 14.0, *)) canAsk |= status == EKAuthorizationStatusWriteOnly;
    Reply(callback, @{@"status": granted ? @"granted" :
                                     (status == EKAuthorizationStatusNotDetermined ? @"undetermined" : @"denied"),
                      @"granted": @(granted), @"canAskAgain": @(canAsk), @"expires": @"never"});
}

void RequestPermission(EKEntityType type, napi_threadsafe_function callback) {
    EKAuthorizationStatus status = [EKEventStore authorizationStatusForEntityType:type];
    if (HasAccess(status) || status == EKAuthorizationStatusDenied || status == EKAuthorizationStatusRestricted) {
        Permission(type, callback);
        return;
    }
    NSString* purpose = type == EKEntityTypeEvent ? @"NSCalendarsUsageDescription" : @"NSRemindersUsageDescription";
    if (@available(macOS 14.0, *)) {
        purpose = type == EKEntityTypeEvent ? @"NSCalendarsFullAccessUsageDescription" : @"NSRemindersFullAccessUsageDescription";
    }
    id description = [NSBundle.mainBundle objectForInfoDictionaryKey:purpose];
    if (![description isKindOfClass:NSString.class] ||
        ![description stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length) {
        Fail(callback, @"ERR_CALENDAR_CONFIGURATION",
             [NSString stringWithFormat:@"The macOS application needs %@ in Info.plist", purpose]);
        return;
    }
    auto complete = ^(BOOL, NSError* error) {
        if (error && [EKEventStore authorizationStatusForEntityType:type] == EKAuthorizationStatusNotDetermined) {
            Fail(callback, @"ERR_CALENDAR_PERMISSION", @"macOS could not request access");
        } else {
            Permission(type, callback);
        }
    };
    if (@available(macOS 14.0, *)) {
        if (type == EKEntityTypeEvent) [EventStore() requestFullAccessToEventsWithCompletion:complete];
        else [EventStore() requestFullAccessToRemindersWithCompletion:complete];
    } else {
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
        [EventStore() requestAccessToEntityType:type completion:complete];
#pragma clang diagnostic pop
    }
}

NSString* SourceType(EKSourceType type) {
    switch (type) {
        case EKSourceTypeLocal: return @"local";
        case EKSourceTypeExchange: return @"exchange";
        case EKSourceTypeCalDAV: return @"caldav";
        case EKSourceTypeMobileMe: return @"mobileme";
        case EKSourceTypeSubscribed: return @"subscribed";
        case EKSourceTypeBirthdays: return @"birthdays";
    }
    return @"local";
}

NSDictionary* Source(EKSource* source) {
    return @{@"id": source.sourceIdentifier, @"type": SourceType(source.sourceType),
             @"name": source.title ?: @""};
}

NSString* CalendarType(EKCalendar* calendar) {
    switch (calendar.type) {
        case EKCalendarTypeLocal: return @"local";
        case EKCalendarTypeCalDAV: return @"caldav";
        case EKCalendarTypeExchange: return @"exchange";
        case EKCalendarTypeSubscription: return @"subscribed";
        case EKCalendarTypeBirthday: return @"birthdays";
    }
    return SourceType(calendar.source.sourceType);
}

NSDictionary* Calendar(EKCalendar* calendar) {
    EKEntityMask entities = calendar.allowedEntityTypes;
    bool events = entities & EKEntityMaskEvent;
    bool reminders = entities & EKEntityMaskReminder;
    id entity = events ? (reminders ? @"both" : @"event") : (reminders ? @"reminder" : NSNull.null);
    NSMutableArray* availabilities = [NSMutableArray array];
    const EKCalendarEventAvailabilityMask mask = calendar.supportedEventAvailabilities;
    if (mask & EKCalendarEventAvailabilityBusy) [availabilities addObject:@"busy"];
    if (mask & EKCalendarEventAvailabilityFree) [availabilities addObject:@"free"];
    if (mask & EKCalendarEventAvailabilityTentative) [availabilities addObject:@"tentative"];
    if (mask & EKCalendarEventAvailabilityUnavailable) [availabilities addObject:@"unavailable"];
    NSString* hex;
    if (calendar.CGColor) {
        NSColor* color = [[NSColor colorWithCGColor:calendar.CGColor] colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
        if (color) hex = [NSString stringWithFormat:@"#%02X%02X%02X",
            (unsigned)lround(color.redComponent * 255), (unsigned)lround(color.greenComponent * 255),
            (unsigned)lround(color.blueComponent * 255)];
    }
    return @{@"id": calendar.calendarIdentifier, @"title": calendar.title ?: @"",
             @"source": calendar.source ? Source(calendar.source) : NSNull.null, @"entityType": entity,
             @"color": hex ?: (id)NSNull.null, @"type": CalendarType(calendar),
             @"allowsModifications": @(calendar.allowsContentModifications), @"allowedAvailabilities": availabilities};
}

void GetCalendars(NSArray* args, napi_threadsafe_function callback) {
    id entity = args.firstObject;
    bool events = !entity || entity == NSNull.null || [entity isEqual:@"event"];
    bool reminders = !entity || entity == NSNull.null || [entity isEqual:@"reminder"];
    if (!events && !reminders) {
        Fail(callback, @"ERR_INVALID_ARGUMENT", @"Expected event or reminder as the calendar entity");
        return;
    }
    if (events && !RequireAccess(EKEntityTypeEvent, callback)) return;
    if (reminders && !RequireAccess(EKEntityTypeReminder, callback)) return;
    NSMutableArray* calendars = [NSMutableArray array];
    if (events) {
        for (EKCalendar* calendar in [EventStore() calendarsForEntityType:EKEntityTypeEvent]) {
            [calendars addObject:Calendar(calendar)];
        }
    }
    if (reminders) {
        for (EKCalendar* calendar in [EventStore() calendarsForEntityType:EKEntityTypeReminder]) {
            [calendars addObject:Calendar(calendar)];
        }
    }
    Reply(callback, calendars);
}
EKCalendar* FindCalendar(NSString* identifier, napi_threadsafe_function callback) {
    EKCalendar* calendar = identifier.length ? [EventStore() calendarWithIdentifier:identifier] : nil;
    if (!calendar) Fail(callback, @"ERR_CALENDAR_NOT_FOUND", @"The calendar does not exist");
    return calendar;
}

EKEntityType CalendarEntity(EKCalendar* calendar) {
    return calendar.allowedEntityTypes & EKEntityMaskEvent ? EKEntityTypeEvent : EKEntityTypeReminder;
}

bool RequireAnyAccess(napi_threadsafe_function callback) {
    if (HasAccess([EKEventStore authorizationStatusForEntityType:EKEntityTypeEvent]) ||
        HasAccess([EKEventStore authorizationStatusForEntityType:EKEntityTypeReminder])) return true;
    Fail(callback, @"ERR_CALENDAR_PERMISSION", @"Calendar or Reminders permission is required");
    return false;
}

void SaveCalendar(NSDictionary* details, napi_threadsafe_function callback) {
    NSString* identifier = StringOption(details, @"id");
    EKCalendar* calendar;
    EKEntityType type;
    if (identifier) {
        if (!RequireAnyAccess(callback)) return;
        calendar = FindCalendar(identifier, callback);
        if (!calendar) return;
        type = CalendarEntity(calendar);
    } else {
        type = [StringOption(details, @"entityType") isEqualToString:@"reminder"]
            ? EKEntityTypeReminder : EKEntityTypeEvent;
    }
    if (!RequireAccess(type, callback)) return;
    if (!calendar) calendar = [EKCalendar calendarForEntityType:type eventStore:EventStore()];
    NSString* title = StringOption(details, @"title");
    if (title) calendar.title = title;
    NSString* sourceIdentifier = StringOption(details, @"sourceId");
    if (!sourceIdentifier && [details[@"source"] isKindOfClass:NSDictionary.class]) {
        sourceIdentifier = StringOption(details[@"source"], @"id");
    }
    if (sourceIdentifier) {
        EKSource* source = [EventStore() sourceWithIdentifier:sourceIdentifier];
        if (!source) {
            Fail(callback, @"ERR_SOURCE_NOT_FOUND", @"The calendar source does not exist");
            return;
        }
        calendar.source = source;
    } else if (!calendar.source) {
        for (EKSource* source in EventStore().sources) {
            if (source.sourceType != EKSourceTypeLocal) continue;
            calendar.source = source;
            break;
        }
    }
    NSString* color = StringOption(details, @"color");
    if (color) {
        NSString* hex = [color hasPrefix:@"#"] ? [color substringFromIndex:1] : color;
        NSScanner* scanner = [NSScanner scannerWithString:hex];
        scanner.charactersToBeSkipped = nil;
        unsigned rgb;
        NSCharacterSet* nonHex = [[NSCharacterSet characterSetWithCharactersInString:@"0123456789abcdefABCDEF"] invertedSet];
        if (hex.length != 6 || [hex rangeOfCharacterFromSet:nonHex].location != NSNotFound ||
            ![scanner scanHexInt:&rgb] || !scanner.isAtEnd) {
            Fail(callback, @"ERR_INVALID_ARGUMENT", @"Invalid calendar color");
            return;
        }
        calendar.CGColor = [NSColor colorWithSRGBRed:(rgb >> 16) / 255.0
                           green:((rgb >> 8) & 255) / 255.0 blue:(rgb & 255) / 255.0 alpha:1].CGColor;
    }
    NSError* error = nil;
    if ([EventStore() saveCalendar:calendar commit:YES error:&error]) {
        Reply(callback, calendar.calendarIdentifier);
    } else {
        Fail(callback, @"ERR_CALENDAR_SAVE", error.localizedDescription ?: @"Could not save the calendar");
    }
}

void DeleteCalendar(id identifier, napi_threadsafe_function callback) {
    if (!RequireAnyAccess(callback)) return;
    EKCalendar* calendar = FindCalendar([identifier isKindOfClass:NSString.class] ? identifier : nil, callback);
    if (!calendar || !RequireAccess(CalendarEntity(calendar), callback)) return;
    NSError* error = nil;
    if ([EventStore() removeCalendar:calendar commit:YES error:&error]) Reply(callback, nil);
    else Fail(callback, @"ERR_CALENDAR_DELETE", error.localizedDescription ?: @"Could not delete the calendar");
}

void GetSources(id identifier, bool byId, napi_threadsafe_function callback) {
    if (!RequireAnyAccess(callback)) return;
    if (byId) {
        EKSource* source = [identifier isKindOfClass:NSString.class]
            ? [EventStore() sourceWithIdentifier:identifier] : nil;
        if (source) Reply(callback, Source(source));
        else Fail(callback, @"ERR_SOURCE_NOT_FOUND", @"The calendar source does not exist");
        return;
    }
    NSMutableArray* sources = [NSMutableArray array];
    for (EKSource* source in EventStore().sources) [sources addObject:Source(source)];
    Reply(callback, sources);
}
}  // namespace

napi_value CalendarRequest(napi_env env, napi_callback_info info) {
    using namespace sveltynx::desktop;
    size_t count = 2;
    napi_value args[2];
    if (napi_get_cb_info(env, info, &count, args, nullptr, nullptr) != napi_ok || count != 2) {
        napi_throw_type_error(env, nullptr, "Expected calendar options and a callback");
        return nullptr;
    }
    NSDictionary* options = ReadOptions(env, args[0]);
    napi_threadsafe_function callback;
    if (!options || !ReadReply(env, args[1], "Sveltynx calendar", callback)) return nullptr;
    dispatch_async(dispatch_get_main_queue(), ^{
        NSString* method = StringOption(options, @"method");
        NSArray* values = [options[@"args"] isKindOfClass:NSArray.class] ? options[@"args"] : @[];
        if ([method isEqualToString:@"getCalendarPermissionsAsync"]) Permission(EKEntityTypeEvent, callback);
        else if ([method isEqualToString:@"getRemindersPermissionsAsync"]) Permission(EKEntityTypeReminder, callback);
        else if ([method isEqualToString:@"requestCalendarPermissionsAsync"]) RequestPermission(EKEntityTypeEvent, callback);
        else if ([method isEqualToString:@"requestRemindersPermissionsAsync"]) RequestPermission(EKEntityTypeReminder, callback);
        else if ([method isEqualToString:@"getCalendarsAsync"]) GetCalendars(values, callback);
        else if ([method isEqualToString:@"saveCalendarAsync"]) {
            id details = values.firstObject;
            if ([details isKindOfClass:NSDictionary.class]) SaveCalendar(details, callback);
            else Fail(callback, @"ERR_INVALID_ARGUMENT", @"Expected calendar details");
        } else if ([method isEqualToString:@"deleteCalendarAsync"]) {
            DeleteCalendar(values.firstObject, callback);
        } else if ([method isEqualToString:@"getSourcesAsync"]) {
            GetSources(nil, false, callback);
        } else if ([method isEqualToString:@"getSourceByIdAsync"]) {
            GetSources(values.firstObject, true, callback);
        } else if ([method isEqualToString:@"getDefaultCalendarAsync"]) {
            if (!RequireAccess(EKEntityTypeEvent, callback)) return;
            EKCalendar* calendar = EventStore().defaultCalendarForNewEvents;
            if (calendar) Reply(callback, Calendar(calendar));
            else Fail(callback, @"ERR_CALENDAR_NOT_FOUND", @"No default event calendar exists");
        } else {
            Fail(callback, @"ERR_METHOD_MISSING", @"Unknown macOS calendar method");
        }
    });
    return nullptr;
}
