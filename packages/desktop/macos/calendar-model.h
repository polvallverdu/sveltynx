#pragma once

#import <EventKit/EventKit.h>

namespace sveltynx::desktop::calendar {
NSDictionary* Object(id value);
NSNumber* Number(id value);
NSDate* ParseDate(id value);
EKAlarm* MakeAlarm(NSDictionary* details);
EKRecurrenceRule* MakeRecurrence(NSDictionary* details);
NSDictionary* Participant(EKParticipant* person);
NSDictionary* Event(EKEvent* event);
NSDictionary* Reminder(EKReminder* reminder);
}  // namespace sveltynx::desktop::calendar
