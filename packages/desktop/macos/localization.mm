#import <Foundation/Foundation.h>

#include <node_api.h>

namespace {
id OrNull(id value) { return value ?: NSNull.null; }

NSDictionary* DescribeLanguage(NSString* tag, NSLocale* settings, NSString* temperature) {
    NSLocale* language = [NSLocale localeWithLocaleIdentifier:tag];
    NSString* region = settings.countryCode;
    NSString* languageRegion = language.countryCode;
    NSString* measurement = [settings objectForKey:NSLocaleMeasurementSystem];
    NSString* system = [measurement.lowercaseString containsString:@"metric"] ? @"metric"
        : ([region isEqualToString:@"GB"] ? @"uk" : @"us");
    const BOOL rtl = language.languageCode &&
        [NSLocale characterDirectionForLanguage:language.languageCode] == NSLocaleLanguageDirectionRightToLeft;
    NSLocale* currencyLocale = languageRegion ? language : settings;

    return @{
        @"languageTag": tag,
        @"languageCode": OrNull(language.languageCode),
        @"languageScriptCode": OrNull(language.scriptCode),
        @"regionCode": OrNull(region),
        @"languageRegionCode": OrNull(languageRegion ?: region),
        @"currencyCode": OrNull(settings.currencyCode),
        @"currencySymbol": OrNull(settings.currencySymbol),
        @"languageCurrencyCode": OrNull(currencyLocale.currencyCode),
        @"languageCurrencySymbol": OrNull(currencyLocale.currencySymbol),
        @"decimalSeparator": OrNull(settings.decimalSeparator),
        @"digitGroupingSeparator": OrNull(settings.groupingSeparator),
        @"textDirection": rtl ? @"rtl" : @"ltr",
        @"measurementSystem": measurement ? system : NSNull.null,
        @"temperatureUnit": region ? temperature : NSNull.null,
    };
}

NSDictionary* DescribeCalendar(NSLocale* settings) {
    NSCalendar* calendar = NSCalendar.autoupdatingCurrentCalendar;
    NSString* identifier = calendar.calendarIdentifier;
    NSDictionary* aliases = @{
        NSCalendarIdentifierGregorian: @"gregory",
        NSCalendarIdentifierEthiopicAmeteMihret: @"ethiopic",
        NSCalendarIdentifierEthiopicAmeteAlem: @"ethioaa",
        NSCalendarIdentifierRepublicOfChina: @"roc",
        NSCalendarIdentifierIslamicTabular: @"islamic-tbla",
        NSCalendarIdentifierIslamicUmmAlQura: @"islamic-umalqura",
    };
    NSString* hourFormat = [NSDateFormatter dateFormatFromTemplate:@"j" options:0 locale:settings];
    return @{
        @"calendar": OrNull(aliases[identifier] ?: identifier),
        @"uses24hourClock": hourFormat
            ? @([hourFormat rangeOfCharacterFromSet:[NSCharacterSet characterSetWithCharactersInString:@"abB"]].location == NSNotFound)
            : NSNull.null,
        @"firstWeekday": @(calendar.firstWeekday),
        @"timeZone": NSTimeZone.localTimeZone.name,
    };
}
}  // namespace

napi_value ReadLocalization(napi_env env, napi_callback_info info) {
    NSLocale* settings = NSLocale.autoupdatingCurrentLocale;
    NSArray<NSString*>* languages = NSLocale.preferredLanguages;
    if (!languages.count) {
        NSString* fallback = [NSLocale canonicalLanguageIdentifierFromString:settings.localeIdentifier];
        languages = @[fallback.length ? fallback : @"und"];
    }

    NSMeasurementFormatter* formatter = [NSMeasurementFormatter new];
    formatter.locale = settings;
    NSString* temperature = [[formatter stringFromMeasurement:
        [[NSMeasurement alloc] initWithDoubleValue:0 unit:NSUnitTemperature.celsius]] containsString:@"F"]
        ? @"fahrenheit" : @"celsius";
    NSMutableArray* locales = [NSMutableArray arrayWithCapacity:languages.count];
    for (NSString* tag in languages) [locales addObject:DescribeLanguage(tag, settings, temperature)];

    NSDictionary* snapshot = @{@"locales": locales, @"calendars": @[DescribeCalendar(settings)]};
    NSError* error;
    NSData* encoded = [NSJSONSerialization dataWithJSONObject:snapshot options:NSJSONWritingSortedKeys error:&error];
    if (!encoded) {
        napi_throw_error(env, nullptr, "Could not read the macOS locale settings");
        return nullptr;
    }
    napi_value result;
    napi_create_string_utf8(env, static_cast<const char*>(encoded.bytes), encoded.length, &result);
    return result;
}
