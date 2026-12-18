#import <EventKit/EventKit.h>

#include "calendar-model.h"
#include "calendar-sheet.h"
#include "window-request.h"

#include <cmath>

namespace {
using sveltynx::desktop::FinishJSON;
using sveltynx::desktop::StringOption;
using sveltynx::desktop::calendar::Event;
using sveltynx::desktop::calendar::MakeAlarm;
using sveltynx::desktop::calendar::MakeRecurrence;
using sveltynx::desktop::calendar::Number;
using sveltynx::desktop::calendar::Object;
using sveltynx::desktop::calendar::ParseDate;
using sveltynx::desktop::calendar::Participant;
using sveltynx::desktop::calendar::Presentation;
using sveltynx::desktop::calendar::RemoveSheetEvent;
using sveltynx::desktop::calendar::ShowEventSheet;
using sveltynx::desktop::calendar::Reminder;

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
    bool both = !entity || entity == NSNull.null || [entity isEqual:@"both"];
    bool events = both || [entity isEqual:@"event"];
    bool reminders = both || [entity isEqual:@"reminder"];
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

id Argument(NSArray* values, NSUInteger index) {
    return index < values.count && values[index] != NSNull.null ? values[index] : nil;
}

NSMutableArray<EKCalendar*>* SearchCalendars(id ids, EKEntityType type, napi_threadsafe_function callback) {
    if (![ids isKindOfClass:NSArray.class]) {
        Fail(callback, @"ERR_INVALID_ARGUMENT", @"Expected an array of calendar IDs");
        return nil;
    }
    NSMutableArray<EKCalendar*>* calendars = [NSMutableArray array];
    EKEntityMask mask = type == EKEntityTypeEvent ? EKEntityMaskEvent : EKEntityMaskReminder;
    for (id identifier in ids) {
        if (identifier == NSNull.null && type == EKEntityTypeReminder) continue;
        EKCalendar* calendar = FindCalendar([identifier isKindOfClass:NSString.class] ? identifier : nil, callback);
        if (!calendar) return nil;
        if (!(calendar.allowedEntityTypes & mask)) {
            Fail(callback, @"ERR_INVALID_ARGUMENT", @"The calendar does not support this item type");
            return nil;
        }
        [calendars addObject:calendar];
    }
    return calendars;
}

EKEvent* FindEvent(id identifier, id instanceDate, napi_threadsafe_function callback) {
    if (![identifier isKindOfClass:NSString.class] || ![identifier length]) {
        Fail(callback, @"ERR_INVALID_ARGUMENT", @"Expected an event ID");
        return nil;
    }
    id item = [EventStore() calendarItemWithIdentifier:identifier];
    EKEvent* event = [item isKindOfClass:EKEvent.class] ? item : [EventStore() eventWithIdentifier:identifier];
    if (!event) {
        Fail(callback, @"ERR_EVENT_NOT_FOUND", @"The event does not exist");
        return nil;
    }
    if (!instanceDate || instanceDate == NSNull.null) return event;
    NSDate* occurrence = ParseDate(instanceDate);
    if (!occurrence) {
        Fail(callback, @"ERR_INVALID_ARGUMENT", @"Invalid instanceStartDate");
        return nil;
    }
    if (fabs([event.startDate timeIntervalSinceDate:occurrence]) < 1.0) return event;
    if (event.calendar) {
        NSPredicate* predicate = [EventStore()
            predicateForEventsWithStartDate:[occurrence dateByAddingTimeInterval:-1]
            endDate:[occurrence dateByAddingTimeInterval:1] calendars:@[event.calendar]];
        for (EKEvent* candidate in [EventStore() eventsMatchingPredicate:predicate]) {
            if (fabs([candidate.startDate timeIntervalSinceDate:occurrence]) >= 1.0) continue;
            if ([candidate.calendarItemIdentifier isEqualToString:identifier] ||
                [candidate.eventIdentifier isEqualToString:event.eventIdentifier]) return candidate;
        }
    }
    Fail(callback, @"ERR_EVENT_NOT_FOUND", @"No recurring event occurs at the requested time");
    return nil;
}

EKReminder* FindReminder(id identifier, napi_threadsafe_function callback) {
    if (![identifier isKindOfClass:NSString.class] || ![identifier length]) {
        Fail(callback, @"ERR_INVALID_ARGUMENT", @"Expected a reminder ID");
        return nil;
    }
    id item = [EventStore() calendarItemWithIdentifier:identifier];
    if ([item isKindOfClass:EKReminder.class]) return item;
    Fail(callback, @"ERR_REMINDER_NOT_FOUND", @"The reminder does not exist");
    return nil;
}

bool ApplyItem(EKCalendarItem* item, NSDictionary* details, EKEntityMask type, napi_threadsafe_function callback) {
    if (NSString* identifier = StringOption(details, @"calendarId")) {
        EKCalendar* calendar = FindCalendar(identifier, callback);
        if (!calendar) return false;
        if (!(calendar.allowedEntityTypes & type)) {
            Fail(callback, @"ERR_INVALID_ARGUMENT", @"The calendar does not support this item type");
            return false;
        }
        item.calendar = calendar;
    }
    if (NSString* title = StringOption(details, @"title")) item.title = title;
    if (NSString* location = StringOption(details, @"location")) item.location = location;
    if (NSString* notes = StringOption(details, @"notes")) item.notes = notes;
    if (NSString* url = StringOption(details, @"url")) item.URL = [NSURL URLWithString:url];
    if (NSString* zone = StringOption(details, @"timeZone")) {
        NSTimeZone* timeZone = [NSTimeZone timeZoneWithName:zone];
        if (!timeZone) {
            Fail(callback, @"ERR_INVALID_ARGUMENT", @"Invalid time zone");
            return false;
        }
        item.timeZone = timeZone;
    }
    id alarms = details[@"alarms"];
    if ([alarms isKindOfClass:NSArray.class]) {
        NSMutableArray* values = [NSMutableArray array];
        for (id definition in alarms) {
            if (EKAlarm* alarm = MakeAlarm(Object(definition))) [values addObject:alarm];
        }
        item.alarms = values;
    }
    if (id definition = details[@"recurrenceRule"]) {
        EKRecurrenceRule* rule = MakeRecurrence(Object(definition));
        if (!rule && definition != NSNull.null) {
            Fail(callback, @"ERR_INVALID_ARGUMENT", @"Invalid recurrence rule");
            return false;
        }
        item.recurrenceRules = rule ? @[rule] : nil;
    }
    return true;
}

EKSpan EventSpan(id options) {
    return Number(Object(options)[@"futureEvents"]).boolValue ? EKSpanFutureEvents : EKSpanThisEvent;
}

void GetEvents(NSArray* args, napi_threadsafe_function callback) {
    NSDate* start = ParseDate(Argument(args, 0));
    NSDate* end = ParseDate(Argument(args, 1));
    if (!start || !end || [start compare:end] == NSOrderedDescending) {
        Fail(callback, @"ERR_INVALID_ARGUMENT", @"Expected a valid event date range");
        return;
    }
    NSArray* calendars = SearchCalendars(Argument(args, 2), EKEntityTypeEvent, callback);
    if (!calendars) return;
    if (!calendars.count) {
        Reply(callback, @[]);
        return;
    }
    NSPredicate* predicate = [EventStore() predicateForEventsWithStartDate:start endDate:end calendars:calendars];
    NSMutableArray* results = [NSMutableArray array];
    for (EKEvent* event in [EventStore() eventsMatchingPredicate:predicate]) [results addObject:Event(event)];
    Reply(callback, results);
}

EKEvent* PrepareEvent(NSDictionary* details, bool presentingNew, napi_threadsafe_function callback) {
    EKEvent* event;
    if (id identifier = presentingNew ? nil : details[@"id"]) {
        event = FindEvent(identifier, details[@"instanceStartDate"], callback);
        if (!event) return nil;
    } else {
        event = [EKEvent eventWithEventStore:EventStore()];
        event.calendar = EventStore().defaultCalendarForNewEvents;
    }
    if (!ApplyItem(event, details, EKEntityMaskEvent, callback)) return nil;
    id suppliedStart = details[@"startDate"];
    id suppliedEnd = details[@"endDate"];
    NSDate* start = suppliedStart ? ParseDate(suppliedStart) : event.startDate;
    NSDate* end = suppliedEnd ? ParseDate(suppliedEnd) : event.endDate;
    if (presentingNew) {
        if (!start && !suppliedStart) start = end ? [end dateByAddingTimeInterval:-3600] : NSDate.date;
        if (!end && !suppliedEnd) end = [start dateByAddingTimeInterval:3600];
    }
    if (!start || !end || [start compare:end] == NSOrderedDescending) {
        Fail(callback, @"ERR_INVALID_ARGUMENT", @"An event needs a valid startDate and endDate");
        return nil;
    }
    event.startDate = start;
    event.endDate = end;
    if (NSNumber* allDay = Number(details[@"allDay"])) event.allDay = allDay.boolValue;
    if (NSString* availability = StringOption(details, @"availability")) {
        NSDictionary* modes = @{@"busy": @(EKEventAvailabilityBusy), @"free": @(EKEventAvailabilityFree),
                                @"tentative": @(EKEventAvailabilityTentative), @"unavailable": @(EKEventAvailabilityUnavailable)};
        event.availability = (EKEventAvailability)[modes[availability] ?: @(EKEventAvailabilityNotSupported) integerValue];
    }
    return event;
}

void SaveEvent(NSDictionary* details, EKSpan span, napi_threadsafe_function callback) {
    EKEvent* event = PrepareEvent(details, false, callback);
    if (!event) return;
    NSError* error = nil;
    if ([EventStore() saveEvent:event span:span commit:YES error:&error]) Reply(callback, event.calendarItemIdentifier);
    else Fail(callback, @"ERR_EVENT_SAVE", error.localizedDescription ?: @"Could not save the event");
}

void DeleteEvent(EKEvent* event, EKSpan span, napi_threadsafe_function callback) {
    NSError* error = nil;
    if ([EventStore() removeEvent:event span:span commit:YES error:&error]) Reply(callback, nil);
    else Fail(callback, @"ERR_EVENT_DELETE", error.localizedDescription ?: @"Could not delete the event");
}

void GetReminders(NSArray* args, napi_threadsafe_function callback) {
    NSArray* calendars = SearchCalendars(Argument(args, 2), EKEntityTypeReminder, callback);
    if (!calendars) return;
    if (!calendars.count) calendars = [EventStore() calendarsForEntityType:EKEntityTypeReminder];
    NSDate* start = ParseDate(Argument(args, 0));
    NSDate* end = ParseDate(Argument(args, 1));
    id status = Argument(args, 3);
    NSPredicate* predicate;
    if ([status isEqual:@"completed"]) {
        predicate = [EventStore() predicateForCompletedRemindersWithCompletionDateStarting:start ending:end calendars:calendars];
    } else if ([status isEqual:@"incomplete"]) {
        predicate = [EventStore() predicateForIncompleteRemindersWithDueDateStarting:start ending:end calendars:calendars];
    } else {
        predicate = [EventStore() predicateForRemindersInCalendars:calendars];
    }
    [EventStore() fetchRemindersMatchingPredicate:predicate completion:^(NSArray<EKReminder*>* reminders) {
        dispatch_async(dispatch_get_main_queue(), ^{
            NSMutableArray* results = [NSMutableArray array];
            for (EKReminder* reminder in reminders) [results addObject:Reminder(reminder)];
            Reply(callback, results);
        });
    }];
}

void SaveReminder(NSDictionary* details, napi_threadsafe_function callback) {
    EKReminder* reminder;
    if (id identifier = details[@"id"]) {
        reminder = FindReminder(identifier, callback);
        if (!reminder) return;
    } else {
        reminder = [EKReminder reminderWithEventStore:EventStore()];
        reminder.calendar = EventStore().defaultCalendarForNewReminders;
    }
    if (!ApplyItem(reminder, details, EKEntityMaskReminder, callback)) return;
    NSCalendar* calendar = NSCalendar.currentCalendar;
    NSCalendarUnit components = NSCalendarUnitYear | NSCalendarUnitMonth | NSCalendarUnitDay;
    NSDateComponents* existing = reminder.dueDateComponents ?: reminder.startDateComponents;
    NSNumber* allDay = Number(details[@"allDay"]);
    bool dateOnly = allDay ? allDay.boolValue : existing && existing.hour == NSDateComponentUndefined;
    if (!dateOnly) components |= NSCalendarUnitHour | NSCalendarUnitMinute | NSCalendarUnitSecond;
    NSDate* start = ParseDate(details[@"startDate"]);
    NSDate* due = ParseDate(details[@"dueDate"]);
    if (allDay && !details[@"startDate"] && reminder.startDateComponents) {
        start = [calendar dateFromComponents:reminder.startDateComponents];
    }
    if (allDay && !details[@"dueDate"] && reminder.dueDateComponents) {
        due = [calendar dateFromComponents:reminder.dueDateComponents];
    }
    if (start) reminder.startDateComponents = [calendar components:components fromDate:start];
    if (due) reminder.dueDateComponents = [calendar components:components fromDate:due];
    if (NSNumber* completed = Number(details[@"completed"])) reminder.completed = completed.boolValue;
    if (NSDate* completionDate = ParseDate(details[@"completionDate"])) reminder.completionDate = completionDate;
    NSError* error = nil;
    if ([EventStore() saveReminder:reminder commit:YES error:&error]) Reply(callback, reminder.calendarItemIdentifier);
    else Fail(callback, @"ERR_REMINDER_SAVE", error.localizedDescription ?: @"Could not save the reminder");
}

void DeleteReminder(EKReminder* reminder, napi_threadsafe_function callback) {
    NSError* error = nil;
    if ([EventStore() removeReminder:reminder commit:YES error:&error]) Reply(callback, nil);
    else Fail(callback, @"ERR_REMINDER_DELETE", error.localizedDescription ?: @"Could not delete the reminder");
}

bool HandleEventSheet(NSWindow* window, NSString* method, NSDictionary* details,
                      napi_threadsafe_function callback) {
    Presentation presentation;
    if ([method isEqualToString:@"createEventInCalendarAsync"]) presentation = Presentation::Create;
    else if ([method isEqualToString:@"openEventInCalendarAsync"]) presentation = Presentation::View;
    else if ([method isEqualToString:@"editEventInCalendarAsync"]) presentation = Presentation::Edit;
    else return false;

    if (!RequireAccess(EKEntityTypeEvent, callback)) return true;
    if (!window || window.attachedSheet) {
        Fail(callback, @"ERR_CALENDAR_DIALOG", @"The window cannot present a calendar sheet right now");
        return true;
    }
    if (!details) {
        Fail(callback, @"ERR_INVALID_ARGUMENT", @"Expected calendar event details");
        return true;
    }

    EKEvent* event = presentation == Presentation::Create
        ? PrepareEvent(details, true, callback)
        : FindEvent(details[@"id"], details[@"instanceStartDate"], callback);
    if (!event) return true;
    bool writable = event.calendar.allowsContentModifications;
    bool editable = presentation == Presentation::Create ||
        (writable && (presentation == Presentation::Edit || Number(details[@"allowsEditing"]).boolValue));
    NSMutableArray<EKCalendar*>* calendars = [NSMutableArray array];
    if (editable) {
        for (EKCalendar* calendar in [EventStore() calendarsForEntityType:EKEntityTypeEvent]) {
            if (calendar.allowsContentModifications) [calendars addObject:calendar];
        }
    }
    if (presentation != Presentation::View && (!editable || !calendars.count)) {
        Fail(callback, @"ERR_CALENDAR_DIALOG", @"A writable event calendar is required");
        return true;
    }

    NSString* originalId = event.calendarItemIdentifier;
    RemoveSheetEvent remove = nil;
    if (presentation != Presentation::Create && editable) {
        remove = ^NSString*(EKSpan span) {
            NSError* error = nil;
            if ([EventStore() removeEvent:event span:span commit:YES error:&error]) return nil;
            return error.localizedDescription ?: @"Could not delete the event";
        };
    }
    ShowEventSheet(window, event, calendars, presentation, editable && calendars.count,
        Number(details[@"allowsCalendarPreview"]).boolValue,
        ^NSString*(EKCalendar* calendar, NSString* title, NSString* location, NSString* notes,
                   NSDate* start, NSDate* end, BOOL allDay, EKSpan span) {
            event.calendar = calendar;
            event.title = title;
            event.location = location.length ? location : nil;
            event.notes = notes.length ? notes : nil;
            event.startDate = start;
            event.endDate = end;
            event.allDay = allDay;
            NSError* error = nil;
            if ([EventStore() saveEvent:event span:span commit:YES error:&error]) return nil;
            return error.localizedDescription ?: @"Could not save the event";
        }, remove,
        ^(NSString* action) {
            if (presentation == Presentation::View) {
                Reply(callback, @{@"action": action});
            } else {
                NSString* identifier = nil;
                if ([action isEqualToString:@"saved"]) identifier = event.calendarItemIdentifier;
                if ([action isEqualToString:@"deleted"]) identifier = originalId;
                Reply(callback, @{@"action": action, @"id": identifier ?: (id)NSNull.null});
            }
        });
    return true;
}

bool HandleEvent(NSString* method, NSArray* args, napi_threadsafe_function callback) {
    static NSSet* methods = [NSSet setWithArray:@[@"getEventsAsync", @"getEventByIdAsync", @"saveEventAsync",
                                           @"deleteEventAsync", @"getAttendeesForEventAsync"]];
    if (!method || ![methods containsObject:method]) return false;
    if (!RequireAccess(EKEntityTypeEvent, callback)) return true;
    NSDictionary* details = Object(Argument(args, 0));
    if ([method isEqualToString:@"getEventsAsync"]) {
        GetEvents(args, callback);
    } else if ([method isEqualToString:@"saveEventAsync"]) {
        if (details) SaveEvent(details, EventSpan(Argument(args, 1)), callback);
        else Fail(callback, @"ERR_INVALID_ARGUMENT", @"Expected event details");
    } else if ([method isEqualToString:@"getEventByIdAsync"]) {
        EKEvent* event = FindEvent(Argument(args, 0), Argument(args, 1), callback);
        if (event) Reply(callback, Event(event));
    } else if (EKEvent* event = FindEvent(details[@"id"], details[@"instanceStartDate"], callback)) {
        if ([method isEqualToString:@"deleteEventAsync"]) {
            DeleteEvent(event, EventSpan(Argument(args, 1)), callback);
        } else {
            NSMutableArray* participants = [NSMutableArray array];
            for (EKParticipant* person in event.attendees) [participants addObject:Participant(person)];
            Reply(callback, participants);
        }
    }
    return true;
}

bool HandleReminder(NSString* method, NSArray* args, napi_threadsafe_function callback) {
    static NSSet* methods = [NSSet setWithArray:@[@"getRemindersAsync", @"getReminderByIdAsync", @"saveReminderAsync",
                                           @"deleteReminderAsync"]];
    if (!method || ![methods containsObject:method]) return false;
    if (!RequireAccess(EKEntityTypeReminder, callback)) return true;
    if ([method isEqualToString:@"getRemindersAsync"]) {
        GetReminders(args, callback);
    } else if ([method isEqualToString:@"saveReminderAsync"]) {
        NSDictionary* details = Object(Argument(args, 0));
        if (details) SaveReminder(details, callback);
        else Fail(callback, @"ERR_INVALID_ARGUMENT", @"Expected reminder details");
    } else if (EKReminder* reminder = FindReminder(Argument(args, 0), callback)) {
        if ([method isEqualToString:@"deleteReminderAsync"]) DeleteReminder(reminder, callback);
        else Reply(callback, Reminder(reminder));
    }
    return true;
}

}  // namespace

napi_value CalendarRequest(napi_env env, napi_callback_info info) {
    using namespace sveltynx::desktop;
    NSView* view;
    NSDictionary* options;
    napi_threadsafe_function callback;
    if (!ReadWindowRequest(env, info, "Sveltynx Calendar", view, options, callback)) return nullptr;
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
        } else if (!HandleEventSheet(view.window, method, Object(values.firstObject), callback) &&
                   !HandleEvent(method, values, callback) && !HandleReminder(method, values, callback)) {
            Fail(callback, @"ERR_METHOD_MISSING", @"Unknown macOS calendar method");
        }
    });
    return nullptr;
}
