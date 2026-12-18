#import <Contacts/Contacts.h>

#include "cache-file.h"
#include "contacts-form.h"
#include "contacts-model.h"
#include "contacts-picker.h"
#include "window-request.h"

namespace {
using sveltynx::desktop::FinishJSON;
using sveltynx::desktop::NewCacheFile;
using sveltynx::desktop::StringOption;
using namespace sveltynx::desktop::contacts;

CNContactStore* Store() {
    static CNContactStore* store = [CNContactStore new];
    return store;
}

dispatch_queue_t StoreQueue() {
    static dispatch_queue_t queue = dispatch_queue_create("dev.sveltynx.contacts", DISPATCH_QUEUE_SERIAL);
    return queue;
}

void Reply(napi_threadsafe_function callback, id value) {
    FinishJSON(callback, @{@"value": value ?: NSNull.null});
}

void Fail(napi_threadsafe_function callback, NSString* code, NSString* message) {
    FinishJSON(callback, @{@"error": @{@"code": code, @"message": message}});
}

void StoreError(napi_threadsafe_function callback, NSError* error) {
    NSString* code = @"ERR_CONTACTS_STORE";
    if ([error.domain isEqualToString:CNErrorDomain]) {
        if (error.code == CNErrorCodeAuthorizationDenied) code = @"ERR_CONTACTS_PERMISSION";
        if (error.code == CNErrorCodeRecordDoesNotExist) code = @"ERR_CONTACT_NOT_FOUND";
    }
    Fail(callback, code, error.localizedDescription ?: @"Contacts could not complete this request");
}

NSString* Text(id value) {
    return [value isKindOfClass:NSString.class] ? value : nil;
}

NSDictionary* Details(id value) {
    return [value isKindOfClass:NSDictionary.class] ? value : @{};
}

NSArray* List(id value) {
    return [value isKindOfClass:NSArray.class] ? value : nil;
}

NSArray<NSString*>* Identifiers(id value) {
    if (NSString* text = Text(value)) return @[text];
    NSMutableArray* ids = [NSMutableArray array];
    for (id entry in List(value)) {
        if (NSString* text = Text(entry)) [ids addObject:text];
    }
    return ids;
}

id Argument(NSArray* args, NSUInteger index) {
    return index < args.count && args[index] != NSNull.null ? args[index] : nil;
}

CNAuthorizationStatus Authorization() {
    return [CNContactStore authorizationStatusForEntityType:CNEntityTypeContacts];
}

NSDictionary* Permission() {
    CNAuthorizationStatus status = Authorization();
    BOOL allowed = status == CNAuthorizationStatusAuthorized;
    BOOL canAsk = status == CNAuthorizationStatusNotDetermined;
    return @{@"status": allowed ? @"granted" : canAsk ? @"undetermined" : @"denied",
             @"granted": @(allowed), @"canAskAgain": @(canAsk), @"expires": @"never",
             @"accessPrivileges": allowed ? @"all" : @"none"};
}

bool RequirePermission(napi_threadsafe_function callback) {
    if (Authorization() == CNAuthorizationStatusAuthorized) return true;
    Fail(callback, @"ERR_CONTACTS_PERMISSION", @"Contacts permission is required");
    return false;
}

void RequestPermission(napi_threadsafe_function callback) {
    if (Authorization() != CNAuthorizationStatusNotDetermined) {
        Reply(callback, Permission());
        return;
    }
    NSString* usage = Text([NSBundle.mainBundle objectForInfoDictionaryKey:@"NSContactsUsageDescription"]);
    if (![usage stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length) {
        Fail(callback, @"ERR_CONTACTS_CONFIGURATION", @"The macOS application needs NSContactsUsageDescription in Info.plist");
        return;
    }
    [Store() requestAccessForEntityType:CNEntityTypeContacts completionHandler:^(BOOL, NSError* error) {
        if (error && Authorization() == CNAuthorizationStatusNotDetermined) StoreError(callback, error);
        else Reply(callback, Permission());
    }];
}

NSArray<CNContact*>* Select(NSDictionary* query, NSArray<id<CNKeyDescriptor>>* keys, NSError** error) {
    CNContactFetchRequest* request = [[CNContactFetchRequest alloc] initWithKeysToFetch:keys];
    if ([query[@"rawContacts"] isKindOfClass:NSNumber.class]) request.unifyResults = ![query[@"rawContacts"] boolValue];
    NSString* sort = StringOption(query, @"sort");
    if ([sort isEqual:@"firstName"]) request.sortOrder = CNContactSortOrderGivenName;
    if ([sort isEqual:@"lastName"]) request.sortOrder = CNContactSortOrderFamilyName;
    id requested = query[@"id"];
    if (requested && requested != NSNull.null) {
        NSArray* identifiers = Identifiers(requested);
        if (!identifiers.count) return @[];
        request.predicate = [CNContact predicateForContactsWithIdentifiers:identifiers];
    } else if (NSString* groupId = StringOption(query, @"groupId")) {
        request.predicate = [CNContact predicateForContactsInGroupWithIdentifier:groupId];
    } else if (NSString* containerId = StringOption(query, @"containerId")) {
        request.predicate = [CNContact predicateForContactsInContainerWithIdentifier:containerId];
    } else if (NSString* term = StringOption(query, @"name"); term.length) {
        request.predicate = [CNContact predicateForContactsMatchingName:term];
    }
    NSMutableArray* contacts = [NSMutableArray array];
    return [Store() enumerateContactsWithFetchRequest:request error:error
        usingBlock:^(CNContact* contact, BOOL*) { [contacts addObject:contact]; }] ? contacts : nil;
}

NSUInteger PageValue(NSDictionary* query, NSString* key, NSUInteger fallback) {
    id value = query[key];
    if (![value isKindOfClass:NSNumber.class]) return fallback;
    return (NSUInteger)MAX(0, [value integerValue]);
}

void GetContacts(NSDictionary* query, NSURL* cache, napi_threadsafe_function callback) {
    NSArray* fields = List(query[@"fields"]);
    NSError* error = nil;
    NSArray* contacts = Select(query, Descriptors(fields), &error);
    if (!contacts) {
        StoreError(callback, error);
        return;
    }
    NSUInteger offset = MIN(contacts.count, PageValue(query, @"pageOffset", 0));
    NSUInteger count = MIN(contacts.count - offset, PageValue(query, @"pageSize", contacts.count));
    NSMutableArray* data = [NSMutableArray arrayWithCapacity:count];
    for (NSUInteger index = offset; index < offset + count; ++index) {
        [data addObject:Serialize(contacts[index], fields, cache)];
    }
    Reply(callback, @{@"data": data, @"total": @(contacts.count), @"hasPreviousPage": @(offset > 0),
                      @"hasNextPage": @(offset + count < contacts.count)});
}

void HasContacts(napi_threadsafe_function callback) {
    CNContactFetchRequest* request = [[CNContactFetchRequest alloc] initWithKeysToFetch:@[CNContactIdentifierKey]];
    NSError* error = nil;
    __block BOOL found = NO;
    if ([Store() enumerateContactsWithFetchRequest:request error:&error usingBlock:^(CNContact*, BOOL* stop) {
        found = *stop = YES;
    }]) Reply(callback, @(found));
    else StoreError(callback, error);
}

CNMutableContact* FindContact(NSString* identifier, NSArray<id<CNKeyDescriptor>>* keys, napi_threadsafe_function callback) {
    if (!identifier.length) {
        Fail(callback, @"ERR_CONTACT_NOT_FOUND", @"A contact ID is required");
        return nil;
    }
    NSError* error = nil;
    CNContact* contact = [Store() unifiedContactWithIdentifier:identifier keysToFetch:keys error:&error];
    if (!contact) StoreError(callback, error);
    return [contact mutableCopy];
}

void SaveContact(NSString* method, NSArray* args, napi_threadsafe_function callback) {
    bool adding = [method isEqual:@"addContactAsync"];
    bool removing = [method isEqual:@"removeContactAsync"];
    NSDictionary* details = Details(Argument(args, 0));
    CNMutableContact* person = adding ? [CNMutableContact new] :
        FindContact(removing ? Text(Argument(args, 0)) : StringOption(details, @"id"),
                    removing ? @[CNContactIdentifierKey] : Descriptors(nil), callback);
    if (!person) return;
    CNSaveRequest* request = [CNSaveRequest new];
    if (removing) [request deleteContact:person];
    else {
        Apply(person, details);
        if (adding) [request addContact:person toContainerWithIdentifier:Text(Argument(args, 1))];
        else [request updateContact:person];
    }
    NSError* error = nil;
    if ([Store() executeSaveRequest:request error:&error]) Reply(callback, removing ? nil : person.identifier);
    else StoreError(callback, error);
}

NSDictionary* Group(CNGroup* group) {
    return @{@"id": group.identifier, @"name": group.name};
}

void GetGroups(NSDictionary* query, napi_threadsafe_function callback) {
    NSPredicate* predicate = nil;
    if (NSString* id = StringOption(query, @"groupId")) predicate = [CNGroup predicateForGroupsWithIdentifiers:@[id]];
    else if (NSString* id = StringOption(query, @"containerId")) {
        predicate = [CNGroup predicateForGroupsInContainerWithIdentifier:id];
    }
    NSError* error = nil;
    NSArray* groups = [Store() groupsMatchingPredicate:predicate error:&error];
    if (!groups) {
        StoreError(callback, error);
        return;
    }
    NSString* name = StringOption(query, @"groupName");
    NSMutableArray* data = [NSMutableArray array];
    for (CNGroup* group in groups) {
        if (!name || [group.name isEqual:name]) [data addObject:Group(group)];
    }
    Reply(callback, data);
}

void GetContainers(NSDictionary* query, napi_threadsafe_function callback) {
    NSPredicate* predicate = nil;
    if (NSString* id = StringOption(query, @"contactId")) {
        predicate = [CNContainer predicateForContainerOfContactWithIdentifier:id];
    } else if (NSString* id = StringOption(query, @"groupId")) {
        predicate = [CNContainer predicateForContainerOfGroupWithIdentifier:id];
    } else if (query[@"containerId"] && query[@"containerId"] != NSNull.null) {
        NSArray* ids = Identifiers(query[@"containerId"]);
        if (!ids.count) { Reply(callback, @[]); return; }
        predicate = [CNContainer predicateForContainersWithIdentifiers:ids];
    }
    NSError* error = nil;
    NSArray* containers = [Store() containersMatchingPredicate:predicate error:&error];
    if (!containers) {
        StoreError(callback, error);
        return;
    }
    NSArray* types = @[@"unassigned", @"local", @"exchange", @"cardDAV"];
    NSMutableArray* data = [NSMutableArray array];
    for (CNContainer* container in containers) {
        NSUInteger type = container.type;
        [data addObject:@{@"id": container.identifier, @"name": container.name,
            @"type": type < types.count ? types[type] : types[0]}];
    }
    Reply(callback, data);
}

CNMutableGroup* FindGroup(id identifier, napi_threadsafe_function callback) {
    NSString* id = Text(identifier);
    NSError* error = nil;
    CNGroup* group = id.length ? [Store() groupsMatchingPredicate:[CNGroup predicateForGroupsWithIdentifiers:@[id]]
        error:&error].firstObject : nil;
    if (error) StoreError(callback, error);
    else if (!group) Fail(callback, @"ERR_CONTACT_GROUP_NOT_FOUND", @"The contact group could not be found");
    return [group mutableCopy];
}

void PresentForm(NSView* view, NSArray* args, napi_threadsafe_function callback) {
    if (!RequirePermission(callback)) return;
    NSString* identifier = Text(Argument(args, 0));
    NSDictionary* input = Details(Argument(args, 1));
    NSDictionary* options = Details(Argument(args, 2));
    bool creating = !identifier || [options[@"isNew"] isEqual:@YES];
    CNMutableContact* source = identifier ? FindContact(identifier, Descriptors(nil), callback) : nil;
    if (identifier && !source) return;
    CNMutableContact* person = creating ? [CNMutableContact new] : source;
    if (creating && source) {
        Apply(person, Serialize(source, nil, nil));
        person.imageData = source.imageData;
    }
    Apply(person, input);
    NSString* groupId = StringOption(options, @"groupId");
    CNMutableGroup* group = groupId.length ? FindGroup(groupId, callback) : nil;
    if (groupId.length && !group) return;
    NSString* containerId = nil;
    if (creating && group) {
        NSError* error = nil;
        NSPredicate* predicate = [CNContainer predicateForContainerOfGroupWithIdentifier:group.identifier];
        containerId = [Store() containersMatchingPredicate:predicate error:&error].firstObject.identifier;
        if (error) {
            StoreError(callback, error);
            return;
        }
    }

    NSDictionary* snapshot = Serialize(person, nil, nil);
    dispatch_async(dispatch_get_main_queue(), ^{
        bool presented = ShowContactForm(view.window, snapshot, options, creating,
            ^(NSDictionary* edits, FormSaved done) {
                dispatch_async(StoreQueue(), ^{
                    Apply(person, edits);
                    CNSaveRequest* request = [CNSaveRequest new];
                    if (creating) {
                        [request addContact:person toContainerWithIdentifier:containerId];
                        if (group) [request addMember:person toGroup:group];
                    } else [request updateContact:person];
                    NSError* error = nil;
                    BOOL saved = [Store() executeSaveRequest:request error:&error];
                    NSString* message = saved ? nil : error.localizedDescription ?: @"Could not save the contact";
                    dispatch_async(dispatch_get_main_queue(), ^{ done(message); });
                });
            },
            ^{ Reply(callback, nil); });
        if (!presented) Fail(callback, @"ERR_CONTACTS_FORM", @"The window cannot present a contact form right now");
    });
}

void SaveGroup(NSString* method, NSArray* args, napi_threadsafe_function callback) {
    bool creating = [method isEqual:@"createGroupAsync"];
    bool renaming = [method isEqual:@"updateGroupNameAsync"];
    bool removing = [method isEqual:@"removeGroupAsync"];
    bool moving = [method isEqual:@"addExistingGroupToContainerAsync"];
    bool addingMember = [method isEqual:@"addExistingContactToGroupAsync"];
    bool membership = addingMember || [method isEqual:@"removeContactFromGroupAsync"];
    CNMutableGroup* group = creating ? [CNMutableGroup new] :
        FindGroup(Argument(args, renaming || membership ? 1 : 0), callback);
    if (!group) return;
    CNSaveRequest* request = [CNSaveRequest new];
    if (creating || renaming) {
        NSString* name = Text(Argument(args, 0));
        if (creating && !name.length) name = NSUUID.UUID.UUIDString;
        if (!name.length) {
            Fail(callback, @"ERR_INVALID_ARGUMENT", @"The group needs a name");
            return;
        }
        group.name = name;
    }
    if (creating || moving) [request addGroup:group toContainerWithIdentifier:Text(Argument(args, 1))];
    if (renaming) [request updateGroup:group];
    if (removing) [request deleteGroup:group];
    if (membership) {
        CNContact* contact = FindContact(Text(Argument(args, 0)), @[CNContactIdentifierKey], callback);
        if (!contact) return;
        if (addingMember) [request addMember:contact toGroup:group];
        else [request removeMember:contact fromGroup:group];
    }
    NSError* error = nil;
    if ([Store() executeSaveRequest:request error:&error]) {
        Reply(callback, creating ? group.identifier : moving ? Group(group) : nil);
    } else StoreError(callback, error);
}

void WriteVCard(NSDictionary* query, NSURL* cache, napi_threadsafe_function callback) {
    NSError* error = nil;
    NSArray* contacts = Select(query, @[[CNContactVCardSerialization descriptorForRequiredKeys]], &error);
    if (!contacts) { StoreError(callback, error); return; }
    if (!contacts.count) { Reply(callback, nil); return; }
    NSData* data = [CNContactVCardSerialization dataWithContacts:contacts error:&error];
    if (!data) { StoreError(callback, error); return; }
    NSURL* file = NewCacheFile(cache, @"contacts", @"vcf");
    if (file && [data writeToURL:file options:NSDataWritingAtomic error:&error]) Reply(callback, file.absoluteString);
    else Fail(callback, @"ERR_CONTACT_EXPORT", @"Could not write the vCard to the app cache");
}

void HandleRequest(NSString* method, NSArray* args, NSURL* cache, napi_threadsafe_function callback) {
    if ([method isEqual:@"getPermissionsAsync"]) { Reply(callback, Permission()); return; }
    if ([method isEqual:@"requestPermissionsAsync"]) { RequestPermission(callback); return; }
    if (!RequirePermission(callback)) return;
    NSDictionary* query = Details(Argument(args, 0));
    static NSSet* contactEdits = [NSSet setWithArray:@[@"addContactAsync", @"updateContactAsync", @"removeContactAsync"]];
    static NSSet* groupEdits = [NSSet setWithArray:@[@"createGroupAsync", @"updateGroupNameAsync",
        @"removeGroupAsync", @"addExistingGroupToContainerAsync", @"addExistingContactToGroupAsync",
        @"removeContactFromGroupAsync"]];
    if ([method isEqual:@"getContactsAsync"]) GetContacts(query, cache, callback);
    else if ([method isEqual:@"hasContactsAsync"]) HasContacts(callback);
    else if ([contactEdits containsObject:method]) SaveContact(method, args, callback);
    else if ([method isEqual:@"getDefaultContainerIdentifierAsync"]) Reply(callback, Store().defaultContainerIdentifier);
    else if ([method isEqual:@"getContainersAsync"]) GetContainers(query, callback);
    else if ([method isEqual:@"getGroupsAsync"]) GetGroups(query, callback);
    else if ([groupEdits containsObject:method]) SaveGroup(method, args, callback);
    else if ([method isEqual:@"writeContactToFileAsync"]) WriteVCard(query, cache, callback);
    else Fail(callback, @"ERR_METHOD_MISSING", @"Unknown macOS Contacts method");
}

id contactsObserver;
napi_threadsafe_function changed = nullptr;

void Notify(napi_env env, napi_value callback, void*, void*) {
    if (!env || !callback) return;
    napi_value receiver;
    napi_get_undefined(env, &receiver);
    napi_call_function(env, receiver, callback, 0, nullptr, nullptr);
}
}  // namespace

napi_value ContactsRequest(napi_env env, napi_callback_info info) {
    using namespace sveltynx::desktop;
    NSView* view;
    NSDictionary* options;
    napi_threadsafe_function callback;
    if (!ReadWindowRequest(env, info, "Sveltynx Contacts", view, options, callback)) return nullptr;
    NSString* method = StringOption(options, @"method") ?: @"";
    NSString* cachePath = StringOption(options, @"cache");
    NSURL* cache = cachePath.length ? [NSURL fileURLWithPath:cachePath isDirectory:YES] : nil;
    NSArray* args = List(options[@"args"]) ?: @[];
    if ([method isEqual:@"presentContactPickerAsync"]) {
        dispatch_async(dispatch_get_main_queue(), ^{ ShowContactPicker(view, cache, callback); });
    } else if ([method isEqual:@"presentFormAsync"]) {
        dispatch_async(StoreQueue(), ^{ PresentForm(view, args, callback); });
    } else dispatch_async(StoreQueue(), ^{ HandleRequest(method, args, cache, callback); });
    return nullptr;
}

napi_value ObserveContacts(napi_env env, napi_callback_info info) {
    size_t count = 1;
    napi_value values[1];
    napi_valuetype type;
    if (napi_get_cb_info(env, info, &count, values, nullptr, nullptr) != napi_ok || count != 1 ||
        napi_typeof(env, values[0], &type) != napi_ok || (type != napi_null && type != napi_function)) {
        napi_throw_type_error(env, nullptr, "Expected a Contacts change callback or null");
        return nullptr;
    }
    napi_threadsafe_function next = nullptr;
    if (type == napi_function) {
        napi_value name;
        napi_create_string_utf8(env, "Sveltynx Contacts changes", NAPI_AUTO_LENGTH, &name);
        if (napi_create_threadsafe_function(env, values[0], nullptr, name, 1, 1, nullptr, nullptr,
                                           nullptr, Notify, &next) != napi_ok) return nullptr;
        napi_unref_threadsafe_function(env, next);
    }
    dispatch_async(dispatch_get_main_queue(), ^{
        if (contactsObserver) {
            [NSNotificationCenter.defaultCenter removeObserver:contactsObserver];
            contactsObserver = nil;
        }
        if (changed) napi_release_threadsafe_function(changed, napi_tsfn_abort);
        changed = next;
        if (next) {
            if (Authorization() == CNAuthorizationStatusAuthorized) (void)Store();
            contactsObserver = [NSNotificationCenter.defaultCenter
                addObserverForName:CNContactStoreDidChangeNotification object:nil queue:NSOperationQueue.mainQueue
                usingBlock:^(NSNotification*) {
                    if (changed == next && Authorization() == CNAuthorizationStatusAuthorized) {
                        napi_call_threadsafe_function(next, nullptr, napi_tsfn_nonblocking);
                    }
                }];
        }
    });
    return nullptr;
}
