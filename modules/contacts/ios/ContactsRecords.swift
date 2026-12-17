// Adapted from Expo (MIT). See NOTICE.
import Foundation
import Sveltynx

struct ContactsQuery {
  let pageSize: Int?
  let pageOffset: Int?
  let fields: [String]?
  let sort: String?
  let name: String?
  let id: [String]?
  let groupId: String?
  let containerId: String?
  let rawContacts: Bool?

  init(_ options: Options) throws {
    pageSize = try options.intOrNil("pageSize")
    pageOffset = try options.intOrNil("pageOffset")
    fields = try contactStrings(options, "fields")
    sort = try options.stringOrNil("sort")
    name = try options.stringOrNil("name")
    id = try contactStrings(options, "id")
    groupId = try options.stringOrNil("groupId")
    containerId = try options.stringOrNil("containerId")
    rawContacts = try options.boolOrNil("rawContacts")
  }
}

struct ContainerQuery {
  let contactId: String?
  let groupId: String?
  let containerId: [String]?

  init(_ options: Options) throws {
    contactId = try options.stringOrNil("contactId")
    groupId = try options.stringOrNil("groupId")
    containerId = try contactStrings(options, "containerId")
  }
}

struct GroupQuery {
  let groupId: String?
  let groupName: String?
  let containerId: String?

  init(_ options: Options) throws {
    groupId = try options.stringOrNil("groupId")
    groupName = try options.stringOrNil("groupName")
    containerId = try options.stringOrNil("containerId")
  }
}

struct Contact {
  let id: String?
  let contactType: String
  let name: String
  let firstName: String?
  let middleName: String?
  let lastName: String?
  let maidenName: String?
  let namePrefix: String?
  let nameSuffix: String?
  let nickname: String?
  let phoneticFirstName: String?
  let phoneticMiddleName: String?
  let phoneticLastName: String?
  let company: String?
  let jobTitle: String?
  let department: String?
  let note: String?
  let imageAvailable: Bool?
  let image: Image?
  let rawImage: Image?
  let birthday: ContactDate?
  let dates: [ContactDate]?
  let relationships: [Relationship]?
  let emails: [Email]?
  let phoneNumbers: [PhoneNumber]?
  let addresses: [Address]?
  let instantMessageAddresses: [InstantMessageAddress]?
  let urlAddresses: [UrlAddress]?
  let nonGregorianBirthday: ContactDate?
  let socialProfiles: [SocialProfile]?

  init(_ options: Options) throws {
    id = try options.stringOrNil("id")
    contactType = try options.stringOrNil("contactType") ?? "person"
    name = try options.stringOrNil("name") ?? ""
    firstName = try options.stringOrNil("firstName")
    middleName = try options.stringOrNil("middleName")
    lastName = try options.stringOrNil("lastName")
    maidenName = try options.stringOrNil("maidenName")
    namePrefix = try options.stringOrNil("namePrefix")
    nameSuffix = try options.stringOrNil("nameSuffix")
    nickname = try options.stringOrNil("nickname")
    phoneticFirstName = try options.stringOrNil("phoneticFirstName")
    phoneticMiddleName = try options.stringOrNil("phoneticMiddleName")
    phoneticLastName = try options.stringOrNil("phoneticLastName")
    company = try options.stringOrNil("company")
    jobTitle = try options.stringOrNil("jobTitle")
    department = try options.stringOrNil("department")
    note = try options.stringOrNil("note")
    imageAvailable = try options.boolOrNil("imageAvailable")
    image = try options["image"].map { _ in try Image(options.options("image")) }
    rawImage = try options["rawImage"].map { _ in try Image(options.options("rawImage")) }
    birthday = try options["birthday"].map { _ in try ContactDate(options.options("birthday")) }
    dates = try contactList(options, "dates", ContactDate.init)
    relationships = try contactList(options, "relationships", Relationship.init)
    emails = try contactList(options, "emails", Email.init)
    phoneNumbers = try contactList(options, "phoneNumbers", PhoneNumber.init)
    addresses = try contactList(options, "addresses", Address.init)
    instantMessageAddresses = try contactList(options, "instantMessageAddresses", InstantMessageAddress.init)
    urlAddresses = try contactList(options, "urlAddresses", UrlAddress.init)
    nonGregorianBirthday = try options["nonGregorianBirthday"].map { _ in try ContactDate(options.options("nonGregorianBirthday")) }
    socialProfiles = try contactList(options, "socialProfiles", SocialProfile.init)
  }
}

struct SocialProfile {
  let service: String?
  let localizedProfile: String?
  let url: URL?
  let username: String?
  let userId: String?
  let label: String
  let id: String?

  init(_ options: Options) throws {
    service = try options.stringOrNil("service")
    localizedProfile = try options.stringOrNil("localizedProfile")
    url = try options.stringOrNil("url").flatMap { URL(string: $0) }
    username = try options.stringOrNil("username")
    userId = try options.stringOrNil("userId")
    label = try options.stringOrNil("label") ?? ""
    id = try options.stringOrNil("id")
  }
}

struct InstantMessageAddress {
  let service: String?
  let username: String?
  let localizedService: String?
  let label: String
  let id: String?

  init(_ options: Options) throws {
    service = try options.stringOrNil("service")
    username = try options.stringOrNil("username")
    localizedService = try options.stringOrNil("localizedService")
    label = try options.stringOrNil("label") ?? ""
    id = try options.stringOrNil("id")
  }
}

struct UrlAddress {
  let label: String
  let url: URL?
  let id: String?

  init(_ options: Options) throws {
    label = try options.stringOrNil("label") ?? ""
    url = try options.stringOrNil("url").flatMap { URL(string: $0) }
    id = try options.stringOrNil("id")
  }
}

struct Email {
  let email: String?
  let isPrimary: Bool?
  let label: String
  let id: String?

  init(_ options: Options) throws {
    email = try options.stringOrNil("email")
    isPrimary = try options.boolOrNil("isPrimary")
    label = try options.stringOrNil("label") ?? ""
    id = try options.stringOrNil("id")
  }
}

struct PhoneNumber {
  let number: String?
  let isPrimary: Bool?
  let digits: String?
  let countryCode: String?
  let label: String
  let id: String?

  init(_ options: Options) throws {
    number = try options.stringOrNil("number")
    isPrimary = try options.boolOrNil("isPrimary")
    digits = try options.stringOrNil("digits")
    countryCode = try options.stringOrNil("countryCode")
    label = try options.stringOrNil("label") ?? ""
    id = try options.stringOrNil("id")
  }
}

struct Address {
  let street: String?
  let city: String?
  let country: String?
  let region: String?
  let neighborhood: String?
  let postalCode: String?
  let poBox: String?
  let isoCountryCode: String?
  let label: String
  let id: String?

  init(_ options: Options) throws {
    street = try options.stringOrNil("street")
    city = try options.stringOrNil("city")
    country = try options.stringOrNil("country")
    region = try options.stringOrNil("region")
    neighborhood = try options.stringOrNil("neighborhood")
    postalCode = try options.stringOrNil("postalCode")
    poBox = try options.stringOrNil("poBox")
    isoCountryCode = try options.stringOrNil("isoCountryCode")
    label = try options.stringOrNil("label") ?? ""
    id = try options.stringOrNil("id")
  }
}

struct Relationship {
  let label: String
  let name: String?
  let id: String?

  init(_ options: Options) throws {
    label = try options.stringOrNil("label") ?? ""
    name = try options.stringOrNil("name")
    id = try options.stringOrNil("id")
  }
}

struct ContactDate {
  let day: Int?
  let month: Int?
  let year: Int?
  let id: String?
  let label: String
  let format: String?

  init(_ options: Options) throws {
    day = try options.intOrNil("day")
    month = try options.intOrNil("month")
    year = try options.intOrNil("year")
    id = try options.stringOrNil("id")
    label = try options.stringOrNil("label") ?? ""
    format = try options.stringOrNil("format")
  }
}

struct Image {
  let uri: String?
  let width: Int?
  let height: Int?
  let base64: String?

  init(_ options: Options) throws {
    uri = try options.stringOrNil("uri")
    width = try options.intOrNil("width")
    height = try options.intOrNil("height")
    base64 = try options.stringOrNil("base64")
  }
}

struct FormOptions {
  let displayedPropertyKeys: [String]?
  let message: String?
  let alternateName: String?
  let allowsEditing: Bool?
  let allowsActions: Bool?
  let shouldShowLinkedContacts: Bool?
  let isNew: Bool?
  let cancelButtonTitle: String?
  let preventAnimation: Bool?
  let groupId: String?

  init(_ options: Options) throws {
    displayedPropertyKeys = try contactStrings(options, "displayedPropertyKeys")
    message = try options.stringOrNil("message")
    alternateName = try options.stringOrNil("alternateName")
    allowsEditing = try options.boolOrNil("allowsEditing")
    allowsActions = try options.boolOrNil("allowsActions")
    shouldShowLinkedContacts = try options.boolOrNil("shouldShowLinkedContacts")
    isNew = try options.boolOrNil("isNew")
    cancelButtonTitle = try options.stringOrNil("cancelButtonTitle")
    preventAnimation = try options.boolOrNil("preventAnimation")
    groupId = try options.stringOrNil("groupId")
  }
}

func contactStrings(_ options: Options, _ key: String) throws -> [String]? {
  if let value = options[key] as? String { return [value] }
  guard let values = try options.listOrNil(key) else { return nil }
  return try (0..<values.count).map { try values.string($0) }
}

private func contactList<T>(_ options: Options, _ key: String, _ parse: (Options) throws -> T) throws -> [T]? {
  guard let values = try options.listOrNil(key) else { return nil }
  return try (0..<values.count).map { try parse(values.options($0)) }
}
