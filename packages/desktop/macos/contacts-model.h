#pragma once

#import <Contacts/Contacts.h>

namespace sveltynx::desktop::contacts {
NSArray<id<CNKeyDescriptor>>* Descriptors(NSArray* fields);
NSDictionary* Serialize(CNContact* person, NSArray* fields, NSURL* cache);
void Apply(CNMutableContact* person, NSDictionary* details);
}  // namespace sveltynx::desktop::contacts
