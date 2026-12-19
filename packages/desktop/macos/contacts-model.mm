#import <ImageIO/ImageIO.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>

#include "cache-file.h"
#include "contacts-model.h"
#include "window-request.h"

namespace sveltynx::desktop::contacts {
namespace {
using sveltynx::desktop::StringOption;

NSDictionary* Names() {
    static NSDictionary* names = @{
        @"firstName": CNContactGivenNameKey, @"middleName": CNContactMiddleNameKey,
        @"lastName": CNContactFamilyNameKey, @"maidenName": CNContactPreviousFamilyNameKey,
        @"nickname": CNContactNicknameKey, @"namePrefix": CNContactNamePrefixKey,
        @"nameSuffix": CNContactNameSuffixKey, @"phoneticFirstName": CNContactPhoneticGivenNameKey,
        @"phoneticMiddleName": CNContactPhoneticMiddleNameKey,
        @"phoneticLastName": CNContactPhoneticFamilyNameKey, @"company": CNContactOrganizationNameKey,
        @"jobTitle": CNContactJobTitleKey, @"department": CNContactDepartmentNameKey,
    };
    return names;
}

NSDictionary* Arrays() {
    static NSDictionary* arrays = @{
        @"emails": CNContactEmailAddressesKey, @"phoneNumbers": CNContactPhoneNumbersKey,
        @"addresses": CNContactPostalAddressesKey, @"socialProfiles": CNContactSocialProfilesKey,
        @"instantMessageAddresses": CNContactInstantMessageAddressesKey, @"urlAddresses": CNContactUrlAddressesKey,
        @"dates": CNContactDatesKey, @"relationships": CNContactRelationsKey,
    };
    return arrays;
}

NSSet* SelectedFields(NSArray* fields) {
    NSMutableSet* selected = [NSMutableSet setWithArray:@[@"firstName", @"middleName", @"lastName",
        @"maidenName", @"nickname", @"company", @"jobTitle", @"department"]];
    if (fields) [selected addObjectsFromArray:fields];
    else {
        [selected addObjectsFromArray:Names().allKeys];
        [selected addObjectsFromArray:Arrays().allKeys];
        [selected addObjectsFromArray:@[@"birthday", @"nonGregorianBirthday", @"image", @"rawImage"]];
    }
    if ([selected containsObject:@"imageBase64"]) [selected addObject:@"image"];
    if ([selected containsObject:@"rawImageBase64"]) [selected addObject:@"rawImage"];
    return selected;
}

NSString* Label(NSString* value) {
    static NSDictionary* labels = @{
        @"home": CNLabelHome, @"work": CNLabelWork, @"other": CNLabelOther,
        @"mobile": CNLabelPhoneNumberMobile, @"iphone": CNLabelPhoneNumberiPhone,
        @"main": CNLabelPhoneNumberMain, @"home fax": CNLabelPhoneNumberHomeFax,
        @"work fax": CNLabelPhoneNumberWorkFax, @"other fax": CNLabelPhoneNumberOtherFax,
        @"pager": CNLabelPhoneNumberPager,
    };
    return value.length ? labels[value.lowercaseString] ?: value : CNLabelOther;
}

NSDictionary* DateValue(NSDateComponents* date) {
    if (!date) return nil;
    NSMutableDictionary* result = [NSMutableDictionary dictionary];
    if (date.month != NSDateComponentUndefined) result[@"month"] = @(date.month - 1);
    if (date.day != NSDateComponentUndefined) result[@"day"] = @(date.day);
    if (date.year != NSDateComponentUndefined) result[@"year"] = @(date.year);
    result[@"format"] = date.calendar.calendarIdentifier;
    return result;
}

NSNumber* Number(NSDictionary* details, NSString* key) {
    id value = details[key];
    return [value isKindOfClass:NSNumber.class] ? value : nil;
}

NSDateComponents* MakeDate(id value) {
    if (![value isKindOfClass:NSDictionary.class]) return nil;
    NSDictionary* fields = value;
    NSDateComponents* date = [NSDateComponents new];
    if (NSNumber* month = Number(fields, @"month")) date.month = month.integerValue + 1;
    if (NSNumber* day = Number(fields, @"day")) date.day = day.integerValue;
    if (NSNumber* year = Number(fields, @"year")) date.year = year.integerValue;
    NSString* format = StringOption(fields, @"format");
    date.calendar = format.length ? [[NSCalendar alloc] initWithCalendarIdentifier:format] : NSCalendar.currentCalendar;
    return date;
}

NSDictionary* PostalFields() {
    static NSDictionary* fields = @{
        @"street": @"street", @"city": @"city", @"region": @"state", @"postalCode": @"postalCode",
        @"country": @"country", @"isoCountryCode": @"ISOCountryCode",
        @"neighborhood": @"subLocality",
    };
    return fields;
}

void EncodeLabel(NSMutableDictionary* result, NSString* key, id value) {
    if ([key isEqual:@"emails"]) result[@"email"] = value;
    else if ([key isEqual:@"phoneNumbers"]) {
        NSString* number = [(CNPhoneNumber*)value stringValue];
        result[@"number"] = number;
        result[@"digits"] = [[number componentsSeparatedByCharactersInSet:
                             NSCharacterSet.decimalDigitCharacterSet.invertedSet] componentsJoinedByString:@""];
    } else if ([key isEqual:@"addresses"]) {
        for (NSString* field in PostalFields()) result[field] = [value valueForKey:PostalFields()[field]];
    } else if ([key isEqual:@"socialProfiles"]) {
        CNSocialProfile* profile = value;
        result[@"service"] = profile.service;
        result[@"localizedProfile"] = [CNSocialProfile localizedStringForService:profile.service];
        result[@"username"] = profile.username;
        result[@"url"] = profile.urlString;
        result[@"userId"] = profile.userIdentifier;
    } else if ([key isEqual:@"instantMessageAddresses"]) {
        CNInstantMessageAddress* message = value;
        result[@"service"] = message.service;
        result[@"localizedService"] = [CNInstantMessageAddress localizedStringForService:message.service];
        result[@"username"] = message.username;
    } else if ([key isEqual:@"urlAddresses"]) result[@"url"] = value;
    else if ([key isEqual:@"relationships"]) result[@"name"] = [(CNContactRelation*)value name];
    else if ([key isEqual:@"dates"]) [result addEntriesFromDictionary:DateValue(value)];
}

id DecodeLabel(NSString* key, NSDictionary* fields) {
    if ([key isEqual:@"emails"]) return StringOption(fields, @"email");
    if ([key isEqual:@"phoneNumbers"]) {
        NSString* number = StringOption(fields, @"number");
        return number.length ? [CNPhoneNumber phoneNumberWithStringValue:number] : nil;
    }
    if ([key isEqual:@"addresses"]) {
        CNMutablePostalAddress* address = [CNMutablePostalAddress new];
        for (NSString* field in PostalFields()) {
            if (NSString* value = StringOption(fields, field)) [address setValue:value forKey:PostalFields()[field]];
        }
        return [address copy];
    }
    if ([key isEqual:@"socialProfiles"]) {
        return [[CNSocialProfile alloc] initWithUrlString:StringOption(fields, @"url")
            username:StringOption(fields, @"username") userIdentifier:StringOption(fields, @"userId")
            service:StringOption(fields, @"service")];
    }
    if ([key isEqual:@"instantMessageAddresses"]) {
        return [[CNInstantMessageAddress alloc] initWithUsername:StringOption(fields, @"username") ?: @""
                                                          service:StringOption(fields, @"service") ?: @""];
    }
    if ([key isEqual:@"urlAddresses"]) return StringOption(fields, @"url");
    if ([key isEqual:@"relationships"]) {
        NSString* name = StringOption(fields, @"name");
        return name.length ? [CNContactRelation contactRelationWithName:name] : nil;
    }
    return MakeDate(fields);
}

NSDictionary* ImageResult(NSData* bytes, NSURL* cache, BOOL base64) {
    if (!bytes.length) return nil;
    CGImageSourceRef image = CGImageSourceCreateWithData((__bridge CFDataRef)bytes, nullptr);
    if (!image) return nil;
    NSDictionary* props = CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(image, 0, nullptr));
    NSString* type = (__bridge NSString*)CGImageSourceGetType(image);
    NSString* extension = type ? [UTType typeWithIdentifier:type].preferredFilenameExtension : nil;
    CFRelease(image);
    NSMutableDictionary* result = [NSMutableDictionary dictionary];
    result[@"width"] = props[(__bridge NSString*)kCGImagePropertyPixelWidth];
    result[@"height"] = props[(__bridge NSString*)kCGImagePropertyPixelHeight];
    NSURL* file = cache && extension ? sveltynx::desktop::NewCacheFile(cache, @"contacts", extension) : nil;
    if (file && [bytes writeToURL:file options:NSDataWritingAtomic error:nil]) result[@"uri"] = file.absoluteString;
    if (base64) result[@"base64"] = [bytes base64EncodedStringWithOptions:0];
    return result;
}
}  // namespace

NSArray<id<CNKeyDescriptor>>* Descriptors(NSArray* fields) {
    NSMutableOrderedSet* keys = [NSMutableOrderedSet orderedSetWithArray:@[
        CNContactIdentifierKey, CNContactTypeKey, CNContactImageDataAvailableKey,
        [CNContactFormatter descriptorForRequiredKeysForStyle:CNContactFormatterStyleFullName],
    ]];
    for (NSString* field in SelectedFields(fields)) {
        NSString* key = Names()[field] ?: Arrays()[field];
        if (key) [keys addObject:key];
    }
    NSDictionary* extra = @{
        @"birthday": CNContactBirthdayKey, @"nonGregorianBirthday": CNContactNonGregorianBirthdayKey,
        @"image": CNContactThumbnailImageDataKey, @"rawImage": CNContactImageDataKey,
    };
    for (NSString* field in SelectedFields(fields)) {
        if (NSString* key = extra[field]) [keys addObject:key];
    }
    return keys.array;
}

NSDictionary* Serialize(CNContact* person, NSArray* fields, NSURL* cache) {
    NSSet* selected = SelectedFields(fields);
    id<CNKeyDescriptor> format = [CNContactFormatter descriptorForRequiredKeysForStyle:CNContactFormatterStyleFullName];
    NSString* name = [person areKeysAvailable:@[format]]
        ? [CNContactFormatter stringFromContact:person style:CNContactFormatterStyleFullName] : nil;
    if (!name.length) {
        NSMutableArray* parts = [NSMutableArray array];
        for (NSString* key in @[CNContactGivenNameKey, CNContactFamilyNameKey, CNContactOrganizationNameKey]) {
            if (![person isKeyAvailable:key]) continue;
            NSString* value = [person valueForKey:key];
            if (value.length) [parts addObject:value];
        }
        name = [parts componentsJoinedByString:@" "];
    }
    NSMutableDictionary* result = [@{@"id": person.identifier, @"name": name ?: @""} mutableCopy];
    if ([person isKeyAvailable:CNContactTypeKey]) {
        result[@"contactType"] = person.contactType == CNContactTypeOrganization ? @"company" : @"person";
    } else result[@"contactType"] = @"person";
    if ([person isKeyAvailable:CNContactImageDataAvailableKey]) result[@"imageAvailable"] = @(person.imageDataAvailable);

    for (NSString* field in selected) {
        NSString* nameKey = Names()[field];
        if (nameKey && [person isKeyAvailable:nameKey]) {
            NSString* value = [person valueForKey:nameKey];
            if (value.length) result[field] = value;
        }
        NSString* arrayKey = Arrays()[field];
        if (!arrayKey || ![person isKeyAvailable:arrayKey]) continue;
        NSMutableArray* records = [NSMutableArray array];
        for (CNLabeledValue* entry in [person valueForKey:arrayKey]) {
            NSMutableDictionary* record = [@{@"id": entry.identifier,
                @"label": [CNLabeledValue localizedStringForLabel:entry.label.length ? entry.label : CNLabelOther]} mutableCopy];
            EncodeLabel(record, field, entry.value);
            [records addObject:record];
        }
        if (records.count) result[field] = records;
    }
    if ([selected containsObject:@"birthday"] && [person isKeyAvailable:CNContactBirthdayKey]) {
        result[@"birthday"] = DateValue(person.birthday);
    }
    if ([selected containsObject:@"nonGregorianBirthday"] && [person isKeyAvailable:CNContactNonGregorianBirthdayKey]) {
        result[@"nonGregorianBirthday"] = DateValue(person.nonGregorianBirthday);
    }
    if ([selected containsObject:@"image"] && [person isKeyAvailable:CNContactThumbnailImageDataKey]) {
        result[@"image"] = ImageResult(person.thumbnailImageData, cache, [selected containsObject:@"imageBase64"]);
    }
    if ([selected containsObject:@"rawImage"] && [person isKeyAvailable:CNContactImageDataKey]) {
        result[@"rawImage"] = ImageResult(person.imageData, cache, [selected containsObject:@"rawImageBase64"]);
    }
    return result;
}

void Apply(CNMutableContact* person, NSDictionary* details) {
    for (NSString* field in Names()) {
        if (NSString* value = StringOption(details, field)) [person setValue:value forKey:Names()[field]];
    }
    if (NSString* type = StringOption(details, @"contactType")) {
        person.contactType = [type isEqual:@"company"] ? CNContactTypeOrganization : CNContactTypePerson;
    }
    if (details[@"birthday"]) person.birthday = MakeDate(details[@"birthday"]);
    if (details[@"nonGregorianBirthday"]) person.nonGregorianBirthday = MakeDate(details[@"nonGregorianBirthday"]);
    for (NSString* field in Arrays()) {
        id records = details[field];
        if (![records isKindOfClass:NSArray.class]) continue;
        NSString* key = Arrays()[field];
        NSMutableDictionary* previous = [NSMutableDictionary dictionary];
        if ([person isKeyAvailable:key]) {
            for (CNLabeledValue* entry in [person valueForKey:key]) previous[entry.identifier] = entry;
        }
        NSMutableArray* values = [NSMutableArray array];
        for (id record in records) {
            if (![record isKindOfClass:NSDictionary.class]) continue;
            id value = DecodeLabel(field, record);
            if (!value) continue;
            NSString* displayLabel = StringOption(record, @"label");
            NSString* identifier = StringOption(record, @"id");
            CNLabeledValue* existing = identifier ? previous[identifier] : nil;
            NSString* label = Label(displayLabel);
            if (existing.label && [displayLabel isEqual:[CNLabeledValue localizedStringForLabel:existing.label]]) {
                label = existing.label;
            }
            [values addObject:existing ? [existing labeledValueBySettingLabel:label value:value]
                                       : [CNLabeledValue labeledValueWithLabel:label value:value]];
        }
        [person setValue:values forKey:key];
    }
    id image = details[@"image"];
    if ([image isKindOfClass:NSDictionary.class]) {
        NSData* bytes = nil;
        if (NSString* base64 = StringOption(image, @"base64")) {
            bytes = [[NSData alloc] initWithBase64EncodedString:base64 options:0];
        } else if (NSString* validatedPath = StringOption(image, @"validatedPath")) {
            bytes = [NSData dataWithContentsOfFile:validatedPath options:NSDataReadingMappedIfSafe error:nil];
        }
        if (bytes) person.imageData = bytes;
    } else if (image == NSNull.null) person.imageData = nil;
}
}  // namespace sveltynx::desktop::contacts
