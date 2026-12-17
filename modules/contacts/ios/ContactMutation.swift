// Adapted from Expo (MIT). See NOTICE.
import Contacts

func mutateContact(_ contact: CNMutableContact, with data: Contact) throws {
    if let firstName = data.firstName {
      contact.givenName = firstName
    }
    if let lastName = data.lastName {
      contact.familyName = lastName
    }
    if let middleName = data.middleName {
      contact.middleName = middleName
    }
    if let maidenName = data.maidenName {
      contact.previousFamilyName = maidenName
    }
    if let nickname = data.nickname {
      contact.nickname = nickname
    }
    if let company = data.company {
      contact.organizationName = company
    }
    if let jobTitle = data.jobTitle {
      contact.jobTitle = jobTitle
    }
    if let department = data.department {
      contact.departmentName = department
    }
    if let namePrefix = data.namePrefix {
      contact.namePrefix = namePrefix
    }
    if let nameSuffix = data.nameSuffix {
      contact.nameSuffix = nameSuffix
    }
    if let phoneticFirstName = data.phoneticFirstName {
      contact.phoneticGivenName = phoneticFirstName
    }
    if let phoneticMiddleName = data.phoneticMiddleName {
      contact.phoneticMiddleName = phoneticMiddleName
    }
    if let phoneticLastName = data.phoneticLastName {
      contact.phoneticFamilyName = phoneticLastName
    }

    contact.birthday = decodeBirthday(data.birthday, contact: contact)

    if let nonGregorianBirthday = data.nonGregorianBirthday {
      let identifier = nonGregorianBirthday.format
      if identifier == "hebrew" || identifier == "islamic" || identifier == "chinese" {
        contact.nonGregorianBirthday = decodeBirthday(nonGregorianBirthday, contact: contact)
      }
    }

    contact.contactType = data.contactType == ContactsKey.contactTypePerson ? .person : .organization

    if let postalAddresses = decodeAddresses(data.addresses) {
      contact.postalAddresses = postalAddresses
    }

    if let phoneNumbers = decodePhoneNumbers(data.phoneNumbers) {
      contact.phoneNumbers = phoneNumbers
    }

    if let emails = decodeEmailAddresses(data.emails) {
      contact.emailAddresses = emails
    }

    if let socialProfiles = decodeSocialProfiles(data.socialProfiles) {
      contact.socialProfiles = socialProfiles
    }

    if let instantMessageAddresses = decodeInstantMessageAddresses( data.instantMessageAddresses) {
      contact.instantMessageAddresses = instantMessageAddresses
    }

    if let urlAddresses = decodeUrlAddresses(data.urlAddresses) {
      contact.urlAddresses = urlAddresses
    }

    if let dates = decodeDates(data.dates) {
      contact.dates = dates
    }

    if let relationships = decodeRelationships(data.relationships) {
      contact.contactRelations = relationships
    }

    if let keyImage = data.image {
      let imageData: Data?
      if let base64 = keyImage.base64 {
        imageData = Data(base64Encoded: base64)
      } else if let address = keyImage.uri, let url = URL(string: address), url.isFileURL {
        imageData = try Data(contentsOf: url)
      } else {
        imageData = nil
      }
      if let imageData {
        contact.imageData = imageData
      }
    }
  }
