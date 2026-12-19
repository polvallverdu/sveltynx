#pragma once

#import <AppKit/AppKit.h>
#import <EventKit/EventKit.h>

namespace sveltynx::desktop::calendar {
enum class Presentation { Create, View, Edit };
using SaveSheetEvent = NSString* (^)(EKCalendar*, NSString*, NSString*, NSString*,
                                    NSDate*, NSDate*, BOOL, EKSpan);
using RemoveSheetEvent = NSString* (^)(EKSpan);
using CompleteSheet = void (^)(NSString* action);

void ShowEventSheet(NSWindow* parent, EKEvent* event, NSArray<EKCalendar*>* calendars,
                    Presentation presentation, bool allowsEditing, bool showsCalendar,
                    SaveSheetEvent save, RemoveSheetEvent remove, CompleteSheet complete);
}  // namespace sveltynx::desktop::calendar
