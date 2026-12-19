#import <CoreLocation/CoreLocation.h>

#include "calendar-model.h"
#include "window-request.h"

#include <cmath>

namespace sveltynx::desktop::calendar {
using sveltynx::desktop::StringOption;

NSDictionary* Object(id value) {
    return [value isKindOfClass:NSDictionary.class] ? value : nil;
}

NSNumber* Number(id value) {
    return [value isKindOfClass:NSNumber.class] ? value : nil;
}

static NSISO8601DateFormatter* DateFormatter() {
    static NSISO8601DateFormatter* formatter = ^{
        NSISO8601DateFormatter* value = [[NSISO8601DateFormatter alloc] init];
        value.formatOptions |= NSISO8601DateFormatWithFractionalSeconds;
        return value;
    }();
    return formatter;
}

NSDate* ParseDate(id input) {
    if (NSNumber* number = Number(input)) {
        double seconds = number.doubleValue / 1000.0;
        return std::isfinite(seconds) ? [NSDate dateWithTimeIntervalSince1970:seconds] : nil;
    }
    if (![input isKindOfClass:NSString.class]) return nil;
    static NSISO8601DateFormatter* wholeSeconds = [[NSISO8601DateFormatter alloc] init];
    return [DateFormatter() dateFromString:input] ?: [wholeSeconds dateFromString:input];
}

static void SetDate(NSMutableDictionary* result, NSString* key, NSDate* date) {
    if (date) result[key] = [DateFormatter() stringFromDate:date];
}

static NSDictionary* Alarm(EKAlarm* alarm) {
    NSMutableDictionary* result = [@{@"relativeOffset": @(alarm.relativeOffset / 60)} mutableCopy];
    SetDate(result, @"absoluteDate", alarm.absoluteDate);
    EKStructuredLocation* location = alarm.structuredLocation;
    if (location) {
        NSMutableDictionary* details = [@{@"radius": @(location.radius)} mutableCopy];
        details[@"title"] = location.title;
        if (alarm.proximity == EKAlarmProximityEnter) details[@"proximity"] = @"enter";
        if (alarm.proximity == EKAlarmProximityLeave) details[@"proximity"] = @"leave";
        if (location.geoLocation) {
            CLLocationCoordinate2D coords = location.geoLocation.coordinate;
            details[@"coords"] = @{@"latitude": @(coords.latitude), @"longitude": @(coords.longitude)};
        }
        result[@"structuredLocation"] = details;
    }
    return result;
}

static NSArray<NSString*>* RecurrenceFrequencies() {
    return @[@"daily", @"weekly", @"monthly", @"yearly"];
}

static NSDictionary* Recurrence(EKRecurrenceRule* rule) {
    NSArray* frequencies = RecurrenceFrequencies();
    NSUInteger frequency = rule.frequency;
    NSMutableDictionary* result = [@{@"frequency": frequency < frequencies.count ? frequencies[frequency] : @"daily",
                                      @"interval": @(rule.interval)} mutableCopy];
    SetDate(result, @"endDate", rule.recurrenceEnd.endDate);
    if (rule.recurrenceEnd.occurrenceCount) result[@"occurrence"] = @(rule.recurrenceEnd.occurrenceCount);
    if (rule.daysOfTheWeek.count) {
        NSMutableArray* weekdays = [NSMutableArray array];
        for (EKRecurrenceDayOfWeek* day in rule.daysOfTheWeek) {
            [weekdays addObject:@{@"dayOfTheWeek": @(day.dayOfTheWeek), @"weekNumber": @(day.weekNumber)}];
        }
        result[@"daysOfTheWeek"] = weekdays;
    }
    result[@"daysOfTheMonth"] = rule.daysOfTheMonth;
    result[@"daysOfTheYear"] = rule.daysOfTheYear;
    result[@"monthsOfTheYear"] = rule.monthsOfTheYear;
    result[@"weeksOfTheYear"] = rule.weeksOfTheYear;
    result[@"setPositions"] = rule.setPositions;
    return result;
}

EKAlarm* MakeAlarm(NSDictionary* details) {
    if (!details) return nil;
    NSDate* absolute = ParseDate(details[@"absoluteDate"]);
    NSNumber* offset = Number(details[@"relativeOffset"]);
    NSDictionary* structured = Object(details[@"structuredLocation"]);
    EKAlarm* alarm;
    if (absolute) alarm = [EKAlarm alarmWithAbsoluteDate:absolute];
    else if (offset && std::isfinite(offset.doubleValue * 60)) alarm = [EKAlarm alarmWithRelativeOffset:offset.doubleValue * 60];
    else if (structured) alarm = [[EKAlarm alloc] init];
    else return nil;
    NSDictionary* coords = Object(structured[@"coords"]);
    NSNumber* latitude = Number(coords[@"latitude"]);
    NSNumber* longitude = Number(coords[@"longitude"]);
    CLLocationCoordinate2D point = CLLocationCoordinate2DMake(latitude.doubleValue, longitude.doubleValue);
    if (latitude && longitude && CLLocationCoordinate2DIsValid(point)) {
        EKStructuredLocation* location = [EKStructuredLocation
            locationWithTitle:StringOption(structured, @"title") ?: @""];
        location.geoLocation = [[CLLocation alloc] initWithLatitude:point.latitude longitude:point.longitude];
        double radius = Number(structured[@"radius"]).doubleValue;
        if (radius >= 0 && std::isfinite(radius)) location.radius = radius;
        alarm.structuredLocation = location;
        NSString* proximity = StringOption(structured, @"proximity");
        if ([proximity isEqualToString:@"enter"]) alarm.proximity = EKAlarmProximityEnter;
        if ([proximity isEqualToString:@"leave"]) alarm.proximity = EKAlarmProximityLeave;
    } else if (!absolute && !offset) {
        return nil;
    }
    return alarm;
}

static NSArray* RecurrenceNumbers(id values, NSInteger minimum, NSInteger maximum) {
    if (![values isKindOfClass:NSArray.class]) return nil;
    NSMutableArray* result = [NSMutableArray array];
    for (id value in values) {
        NSNumber* number = Number(value);
        double index = number.doubleValue;
        if (number && index != 0 && index >= minimum && index <= maximum && std::floor(index) == index) {
            [result addObject:number];
        }
    }
    return result.count ? result : nil;
}

EKRecurrenceRule* MakeRecurrence(NSDictionary* details) {
    NSString* name = StringOption(details, @"frequency");
    if (!name) return nil;
    NSUInteger frequency = [RecurrenceFrequencies() indexOfObject:name];
    if (frequency == NSNotFound) return nil;
    EKRecurrenceEnd* end;
    if (NSDate* date = ParseDate(details[@"endDate"])) end = [EKRecurrenceEnd recurrenceEndWithEndDate:date];
    else if (NSInteger count = Number(details[@"occurrence"]).integerValue; count > 0) {
        end = [EKRecurrenceEnd recurrenceEndWithOccurrenceCount:count];
    }
    NSMutableArray* weekdays = [NSMutableArray array];
    id days = details[@"daysOfTheWeek"];
    if ([days isKindOfClass:NSArray.class]) {
        for (id entry in days) {
            NSDictionary* day = Object(entry);
            NSInteger weekday = Number(day[@"dayOfTheWeek"]).integerValue;
            NSInteger week = Number(day[@"weekNumber"]).integerValue;
            if (weekday >= EKWeekdaySunday && weekday <= EKWeekdaySaturday && week >= -53 && week <= 53) {
                [weekdays addObject:[EKRecurrenceDayOfWeek dayOfWeek:(EKWeekday)weekday weekNumber:week]];
            }
        }
    }
    return [[EKRecurrenceRule alloc]
        initRecurrenceWithFrequency:(EKRecurrenceFrequency)frequency
        interval:MAX(1, Number(details[@"interval"]).integerValue)
        daysOfTheWeek:weekdays.count ? weekdays : nil
        daysOfTheMonth:RecurrenceNumbers(details[@"daysOfTheMonth"], -31, 31)
        monthsOfTheYear:RecurrenceNumbers(details[@"monthsOfTheYear"], 1, 12)
        weeksOfTheYear:RecurrenceNumbers(details[@"weeksOfTheYear"], -53, 53)
        daysOfTheYear:RecurrenceNumbers(details[@"daysOfTheYear"], -366, 366)
        setPositions:RecurrenceNumbers(details[@"setPositions"], -366, 366)
        end:end];
}

NSDictionary* Participant(EKParticipant* person) {
    NSArray* roles = @[@"unknown", @"required", @"optional", @"chair", @"notParticipant"];
    NSArray* types = @[@"unknown", @"person", @"room", @"resource", @"group"];
    NSArray* statuses = @[@"unknown", @"pending", @"accepted", @"declined", @"tentative",
                           @"delegated", @"completed", @"inProcess"];
    auto entry = ^NSString*(NSArray* table, NSUInteger index) {
        return index < table.count ? table[index] : table[0];
    };
    NSMutableDictionary* result = [@{
        @"isCurrentUser": @(person.isCurrentUser), @"role": entry(roles, person.participantRole),
        @"type": entry(types, person.participantType), @"status": entry(statuses, person.participantStatus)
    } mutableCopy];
    result[@"name"] = person.name;
    result[@"url"] = person.URL.absoluteString.stringByRemovingPercentEncoding;
    return result;
}

static NSMutableDictionary* Item(EKCalendarItem* item) {
    NSMutableDictionary* result = [NSMutableDictionary dictionary];
    result[@"id"] = item.calendarItemIdentifier;
    result[@"calendarId"] = item.calendar.calendarIdentifier;
    result[@"title"] = item.title;
    result[@"location"] = item.location;
    result[@"notes"] = item.notes;
    result[@"url"] = item.URL.absoluteString.stringByRemovingPercentEncoding;
    result[@"timeZone"] = item.timeZone.name;
    SetDate(result, @"creationDate", item.creationDate);
    SetDate(result, @"lastModifiedDate", item.lastModifiedDate);
    if (item.alarms) {
        NSMutableArray* alarms = [NSMutableArray array];
        for (EKAlarm* alarm in item.alarms) [alarms addObject:Alarm(alarm)];
        result[@"alarms"] = alarms;
    }
    if (EKRecurrenceRule* recurrence = item.recurrenceRules.firstObject) {
        result[@"recurrenceRule"] = Recurrence(recurrence);
    }
    return result;
}

NSDictionary* Event(EKEvent* event) {
    NSMutableDictionary* result = Item(event);
    SetDate(result, @"startDate", event.startDate);
    SetDate(result, @"endDate", event.endDate);
    SetDate(result, @"originalStartDate", event.occurrenceDate);
    result[@"allDay"] = @(event.isAllDay);
    result[@"isDetached"] = @(event.isDetached);
    switch (event.availability) {
        case EKEventAvailabilityBusy: result[@"availability"] = @"busy"; break;
        case EKEventAvailabilityFree: result[@"availability"] = @"free"; break;
        case EKEventAvailabilityTentative: result[@"availability"] = @"tentative"; break;
        case EKEventAvailabilityUnavailable: result[@"availability"] = @"unavailable"; break;
        default: result[@"availability"] = @"notSupported"; break;
    }
    switch (event.status) {
        case EKEventStatusConfirmed: result[@"status"] = @"confirmed"; break;
        case EKEventStatusTentative: result[@"status"] = @"tentative"; break;
        case EKEventStatusCanceled: result[@"status"] = @"cancelled"; break;
        default: result[@"status"] = @"none"; break;
    }
    if (event.organizer) result[@"organizer"] = Participant(event.organizer);
    return result;
}

NSDictionary* Reminder(EKReminder* reminder) {
    NSMutableDictionary* result = Item(reminder);
    NSCalendar* calendar = NSCalendar.currentCalendar;
    NSDateComponents* start = reminder.startDateComponents;
    NSDateComponents* due = reminder.dueDateComponents;
    if (start) SetDate(result, @"startDate", [calendar dateFromComponents:start]);
    if (due) SetDate(result, @"dueDate", [calendar dateFromComponents:due]);
    NSDateComponents* day = due ?: start;
    if (day) result[@"allDay"] = @(day.hour == NSDateComponentUndefined);
    result[@"completed"] = @(reminder.isCompleted);
    SetDate(result, @"completionDate", reminder.completionDate);
    return result;
}

}  // namespace sveltynx::desktop::calendar
