#import <AppKit/AppKit.h>

#include <atomic>
#include <cstdint>
#include <cstring>
#include <memory>
#include <node_api.h>
#include <optional>
#include <string>

namespace {
struct PickerResult {
    bool error;
    std::optional<std::string> value;
};

std::atomic<uint32_t> next_picker{1};

// Only the AppKit main queue reads or writes this dictionary.
NSMutableDictionary<NSNumber*, NSAlert*>* ActivePickers() {
    static auto* alerts = [NSMutableDictionary<NSNumber*, NSAlert*> new];
    return alerts;
}

NSString* ReadText(napi_env env, napi_value value) {
    size_t length;
    if (napi_get_value_string_utf8(env, value, nullptr, 0, &length) != napi_ok) return nil;
    std::string buffer(length + 1, '\0');
    if (napi_get_value_string_utf8(env, value, buffer.data(), buffer.size(), &length) != napi_ok) {
        return nil;
    }
    return [[NSString alloc] initWithBytes:buffer.data() length:length encoding:NSUTF8StringEncoding];
}

void Deliver(napi_env env, napi_value callback, void*, void* data) {
    std::unique_ptr<PickerResult> reply(static_cast<PickerResult*>(data));
    if (!env || !callback) return;
    napi_value receiver;
    napi_get_undefined(env, &receiver);
    napi_value arguments[2];
    napi_get_null(env, &arguments[0]);
    napi_get_null(env, &arguments[1]);
    if (reply->value) {
        const std::string& value = *reply->value;
        napi_create_string_utf8(env, value.data(), value.size(), &arguments[reply->error ? 0 : 1]);
    }
    napi_call_function(env, receiver, callback, 2, arguments, nullptr);
}

void Finish(napi_threadsafe_function callback, NSString* value, bool error = false) {
    auto reply = std::make_unique<PickerResult>();
    reply->error = error;
    if (value) reply->value = value.UTF8String ?: "";
    if (napi_call_threadsafe_function(callback, reply.get(), napi_tsfn_nonblocking) == napi_ok) {
        reply.release();
    }
    napi_release_threadsafe_function(callback, napi_tsfn_release);
}

NSString* StringOption(NSDictionary* options, NSString* key) {
    id value = options[key];
    return [value isKindOfClass:NSString.class] ? value : nil;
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

napi_value PresentDatePicker(napi_env env, napi_callback_info info) {
    size_t argc = 3;
    napi_value args[3];
    void* data;
    size_t length;
    if (napi_get_cb_info(env, info, &argc, args, nullptr, nullptr) != napi_ok || argc != 3 ||
        napi_get_buffer_info(env, args[0], &data, &length) != napi_ok || length != sizeof(void*)) {
        napi_throw_type_error(env, nullptr, "Expected a Lynxtron window handle, picker options and callback");
        return nullptr;
    }

    NSString* encoded = ReadText(env, args[1]);
    NSData* json = [encoded dataUsingEncoding:NSUTF8StringEncoding];
    id options = json ? [NSJSONSerialization JSONObjectWithData:json options:0 error:nullptr] : nil;
    if (![options isKindOfClass:NSDictionary.class]) {
        napi_throw_type_error(env, nullptr, "Expected encoded picker options");
        return nullptr;
    }

    napi_threadsafe_function callback;
    napi_value name;
    napi_create_string_utf8(env, "Sveltynx date picker", NAPI_AUTO_LENGTH, &name);
    if (napi_create_threadsafe_function(env, args[2], nullptr, name, 0, 1, nullptr, nullptr,
                                      nullptr, Deliver, &callback) != napi_ok) {
        napi_throw_type_error(env, nullptr, "Expected a picker callback");
        return nullptr;
    }
    napi_unref_threadsafe_function(env, callback);

    void* pointer;
    std::memcpy(&pointer, data, sizeof(pointer));
    NSView* view = (__bridge NSView*)pointer;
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
