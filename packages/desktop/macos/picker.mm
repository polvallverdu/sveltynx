#import <AppKit/AppKit.h>

#include <atomic>
#include <cstdint>
#include "window-request.h"

namespace {
using sveltynx::desktop::Finish;
using sveltynx::desktop::StringOption;

std::atomic<uint32_t> next_picker{1};

// Only the AppKit main queue reads or writes this dictionary.
NSMutableDictionary<NSNumber*, NSAlert*>* ActivePickers() {
    static auto* alerts = [NSMutableDictionary<NSNumber*, NSAlert*> new];
    return alerts;
}

void ShowPicker(NSWindow* parent, uint32_t id, NSDictionary* options, napi_threadsafe_function callback) {
    if (!parent) {
        Finish(callback, @"The app window is no longer available", true);
        return;
    }

    NSString* mode = StringOption(options, @"mode");
    const BOOL date = [mode isEqualToString:@"date"];
    const BOOL time = [mode isEqualToString:@"time"];
    if (!date && !time && ![mode isEqualToString:@"datetime"]) {
        Finish(callback, @"Expected a date, time or datetime picker", true);
        return;
    }

    // Both sides exchange wall-clock fields. Use a Gregorian calendar in a fixed zone so
    // conversions inside the control cannot move a chosen time across a daylight-saving gap.
    NSDateFormatter* format = [NSDateFormatter new];
    format.calendar = [[NSCalendar alloc] initWithCalendarIdentifier:NSCalendarIdentifierGregorian];
    format.locale = [[NSLocale alloc] initWithLocaleIdentifier:@"en_US_POSIX"];
    format.timeZone = [NSTimeZone timeZoneForSecondsFromGMT:0];
    format.dateFormat = date ? @"yyyy-MM-dd" : time ? @"HH:mm" : @"yyyy-MM-dd'T'HH:mm";

    NSString* initial = StringOption(options, @"value");
    NSString* low = StringOption(options, @"minimum");
    NSString* high = StringOption(options, @"maximum");
    NSDate* value = initial ? [format dateFromString:initial] : nil;
    NSDate* minimum = low ? [format dateFromString:low] : nil;
    NSDate* maximum = high ? [format dateFromString:high] : nil;
    if (!value || (low && !minimum) || (high && !maximum) ||
        (minimum && maximum && [minimum compare:maximum] == NSOrderedDescending)) {
        Finish(callback, @"The picker needs a valid value and range", true);
        return;
    }

    NSDatePicker* picker = [[NSDatePicker alloc] initWithFrame:NSZeroRect];
    picker.datePickerStyle = date ? NSDatePickerStyleClockAndCalendar : NSDatePickerStyleTextFieldAndStepper;
    picker.datePickerElements = date ? NSDatePickerElementFlagYearMonthDay :
        time ? NSDatePickerElementFlagHourMinute :
        NSDatePickerElementFlagYearMonthDay | NSDatePickerElementFlagHourMinute;
    picker.calendar = format.calendar;
    picker.timeZone = format.timeZone;
    NSLocale* locale = NSLocale.currentLocale;
    if (!date && [options[@"is24Hour"] isKindOfClass:NSNumber.class]) {
        NSString* current = locale.localeIdentifier;
        NSString* cycle = [options[@"is24Hour"] boolValue] ? @"h23" : @"h12";
        NSString* separator = [current containsString:@"@"] ? @";" : @"@";
        locale = [[NSLocale alloc] initWithLocaleIdentifier:
            [NSString stringWithFormat:@"%@%@hours=%@", current, separator, cycle]];
    }
    picker.locale = locale;
    picker.minDate = minimum;
    picker.maxDate = maximum;
    picker.dateValue = value;
    [picker sizeToFit];

    NSAlert* alert = [NSAlert new];
    NSString* title = StringOption(options, @"title");
    alert.messageText = title.length ? title :
        date ? @"Choose a date" : time ? @"Choose a time" : @"Choose a date and time";
    [alert addButtonWithTitle:@"OK"];
    NSButton* cancel = [alert addButtonWithTitle:@"Cancel"];
    cancel.keyEquivalent = @"\033";
    alert.accessoryView = picker;

    ActivePickers()[@(id)] = alert;
    [alert beginSheetModalForWindow:parent completionHandler:^(NSModalResponse response) {
        [ActivePickers() removeObjectForKey:@(id)];
        Finish(callback, response == NSAlertFirstButtonReturn ? [format stringFromDate:picker.dateValue] : nil);
    }];
    [alert.window makeFirstResponder:picker];
}
}  // namespace

/** Where the Lynx page starts in its window, from the window's top left corner: a sidebar or a toolbar moves it. */
napi_value PageOrigin(napi_env env, napi_callback_info info) {
    size_t argc = 1;
    napi_value arg;
    NSView* view = nil;
    if (napi_get_cb_info(env, info, &argc, &arg, nullptr, nullptr) != napi_ok || argc != 1 ||
        !(view = sveltynx::desktop::ReadWindowHandle(env, arg))) {
        napi_throw_type_error(env, nullptr, "Expected a Lynxtron window handle");
        return nullptr;
    }
    __block NSView* page = nil;
    __block void (^find)(NSView*);
    __block __weak void (^weakFind)(NSView*);
    find = ^(NSView* candidate) {
        if (!page && [NSStringFromClass(candidate.class) containsString:@"FlutterView"]) page = candidate;
        for (NSView* child in candidate.subviews) weakFind(child);
    };
    weakFind = find;
    if (view.window.contentView) find(view.window.contentView);
    NSView* target = page ?: view;
    const NSRect frame = [target convertRect:target.bounds toView:nil];
    napi_value result, x, y;
    napi_create_object(env, &result);
    napi_create_double(env, NSMinX(frame), &x);
    napi_create_double(env, target.window ? NSHeight(target.window.frame) - NSMaxY(frame) : 0, &y);
    napi_set_named_property(env, result, "x", x);
    napi_set_named_property(env, result, "y", y);
    return result;
}

napi_value PresentDatePicker(napi_env env, napi_callback_info info) {
    NSView* view;
    NSDictionary* options;
    napi_threadsafe_function callback;
    if (!sveltynx::desktop::ReadWindowRequest(env, info, "Sveltynx date picker", view, options, callback)) {
        return nullptr;
    }
    const uint32_t id = next_picker++;
    dispatch_async(dispatch_get_main_queue(), ^{ ShowPicker(view.window, id, options, callback); });

    napi_value result;
    napi_create_uint32(env, id, &result);
    return result;
}

napi_value DismissDatePicker(napi_env env, napi_callback_info info) {
    size_t argc = 1;
    napi_value arg;
    uint32_t id;
    if (napi_get_cb_info(env, info, &argc, &arg, nullptr, nullptr) != napi_ok || argc != 1 ||
        napi_get_value_uint32(env, arg, &id) != napi_ok) {
        napi_throw_type_error(env, nullptr, "Expected a picker ID");
        return nullptr;
    }
    dispatch_async(dispatch_get_main_queue(), ^{
        NSWindow* sheet = ActivePickers()[@(id)].window;
        [sheet.sheetParent endSheet:sheet returnCode:NSModalResponseCancel];
    });
    napi_value result;
    napi_get_undefined(env, &result);
    return result;
}
