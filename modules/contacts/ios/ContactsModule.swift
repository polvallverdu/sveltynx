import Contacts
import ContactsUI
import Sveltynx
import SwiftUI
import UIKit

final class ContactsModule: NativeModule, CNContactPickerDelegate, CNContactViewControllerDelegate, UIAdaptivePresentationControllerDelegate {
	private let store = CNContactStore()
	private let queue = DispatchQueue(label: "dev.sveltynx.contacts")
	private var observer: NSObjectProtocol?
	private var picker: CNContactPickerViewController?
	private var contactAnswer: CheckedContinuation<[String: Any]?, Error>?
	private var form: UINavigationController?
	private var formAnswer: CheckedContinuation<Void, Error>?
	private var accessHost: UIViewController?
	private var accessAnswer: CheckedContinuation<[String], Error>?

	override func define() {
		asyncFunction("getPermissionsAsync") { _ in Self.permission() }
		asyncFunction("requestPermissionsAsync") { [unowned self] _ in
			if CNContactStore.authorizationStatus(for: .contacts) == .notDetermined {
				_ = try await store.requestAccess(for: .contacts)
			}
			return Self.permission()
		}
		asyncFunction("getContactsAsync", on: { [unowned self] _ in queue }) { [unowned self] args in
			try page(ContactsQuery(args.options(0)))
		}
		asyncFunction("hasContactsAsync", on: { [unowned self] _ in queue }) { [unowned self] _ in
			try Self.require()
			let request = CNContactFetchRequest(keysToFetch: [CNContactIdentifierKey as CNKeyDescriptor])
			var found = false
			try store.enumerateContacts(with: request) { _, stop in
				found = true
				stop.pointee = true
			}
			return found
		}
		asyncFunction("addContactAsync", on: { [unowned self] _ in queue }) { [unowned self] args in
			try Self.require()
			let person = CNMutableContact()
			try mutateContact(person, with: Contact(args.options(0)))
			let request = CNSaveRequest()
			request.add(person, toContainerWithIdentifier: try args.stringOrNil(1))
			try store.execute(request)
			return person.identifier
		}
		asyncFunction("updateContactAsync", on: { [unowned self] _ in queue }) { [unowned self] args in
			try Self.require()
			let data = try Contact(args.options(0))
			guard let id = data.id else { throw ModuleError("ERR_CONTACT_NOT_FOUND", "The contact id is required") }
			let person = try mutableContact(id, keys: getDescriptors(for: nil))
			try mutateContact(person, with: data)
			let request = CNSaveRequest()
			request.update(person)
			try store.execute(request)
			return person.identifier
		}
		asyncFunction("removeContactAsync", on: { [unowned self] _ in queue }) { [unowned self] args in
			try Self.require()
			let person = try mutableContact(args.string(0))
			let request = CNSaveRequest()
			request.delete(person)
			try store.execute(request)
			return nil
		}
		asyncFunction("getDefaultContainerIdentifierAsync", on: { [unowned self] _ in queue }) { [unowned self] _ in
			try Self.require()
			return store.defaultContainerIdentifier()
		}
		asyncFunction("getContainersAsync", on: { [unowned self] _ in queue }) { [unowned self] args in
			try Self.require()
			let options = try ContainerQuery(args.options(0))
			let predicate: NSPredicate?
			if let id = options.contactId { predicate = CNContainer.predicateForContainerOfContact(withIdentifier: id) }
			else if let id = options.groupId { predicate = CNContainer.predicateForContainerOfGroup(withIdentifier: id) }
			else if let ids = options.containerId { predicate = CNContainer.predicateForContainers(withIdentifiers: ids) }
			else { predicate = nil }
			return try store.containers(matching: predicate).map(encodeContainer)
		}
		asyncFunction("getGroupsAsync", on: { [unowned self] _ in queue }) { [unowned self] args in
			try Self.require()
			let options = try GroupQuery(args.options(0))
			let predicate: NSPredicate?
			if let id = options.groupId { predicate = CNGroup.predicateForGroups(withIdentifiers: [id]) }
			else if let id = options.containerId { predicate = CNGroup.predicateForGroupsInContainer(withIdentifier: id) }
			else { predicate = nil }
			return try store.groups(matching: predicate).filter { options.groupName == nil || $0.name == options.groupName }.compactMap(encodeGroup)
		}
		asyncFunction("createGroupAsync", on: { [unowned self] _ in queue }) { [unowned self] args in
			try Self.require()
			let group = CNMutableGroup()
			group.name = try args.string(0)
			let request = CNSaveRequest()
			request.add(group, toContainerWithIdentifier: try args.stringOrNil(1))
			try store.execute(request)
			return group.identifier
		}
		asyncFunction("updateGroupNameAsync", on: { [unowned self] _ in queue }) { [unowned self] args in
			try Self.require()
			let group = try mutableGroup(args.string(1))
			group.name = try args.string(0)
			let request = CNSaveRequest()
			request.update(group)
			try store.execute(request)
			return nil
		}
		asyncFunction("removeGroupAsync", on: { [unowned self] _ in queue }) { [unowned self] args in
			try Self.require()
			let request = CNSaveRequest()
			request.delete(try mutableGroup(args.string(0)))
			try store.execute(request)
			return nil
		}
		asyncFunction("addExistingGroupToContainerAsync", on: { [unowned self] _ in queue }) { [unowned self] args in
			try Self.require()
			let group = try mutableGroup(args.string(0))
			let request = CNSaveRequest()
			request.add(group, toContainerWithIdentifier: try args.string(1))
			try store.execute(request)
			return encodeGroup(group)
		}
		for adding in [true, false] {
			let name = adding ? "addExistingContactToGroupAsync" : "removeContactFromGroupAsync"
			asyncFunction(name, on: { [unowned self] _ in queue }) { [unowned self] args in
				try Self.require()
				let contact = try mutableContact(args.string(0))
				let group = try mutableGroup(args.string(1))
				let request = CNSaveRequest()
				if adding { request.addMember(contact, to: group) }
				else { request.removeMember(contact, from: group) }
				try store.execute(request)
				return nil
			}
		}
		asyncFunction("writeContactToFileAsync", on: { [unowned self] _ in queue }) { [unowned self] args in
			try Self.require()
			return try vCard(ContactsQuery(args.options(0)))?.absoluteString
		}
		asyncFunction("shareContactAsync") { [unowned self] args in
			let id = try args.string(0)
			try await share(id, message: args.stringOrNil(1))
			return nil
		}
		asyncFunction("presentFormAsync") { [unowned self] args in
			try await presentForm(args)
			return nil
		}
		asyncFunction("presentContactPickerAsync") { [unowned self] _ in try await presentPicker() }
		asyncFunction("presentAccessPickerAsync") { [unowned self] _ in try await presentAccessPicker() }
	}

	private static func permission() -> [String: Any] {
		let status = CNContactStore.authorizationStatus(for: .contacts)
		var result: [String: Any]
		if #available(iOS 18.0, *), status == .limited {
			result = permissionResponse("granted")
			result["accessPrivileges"] = "limited"
		} else {
			switch status {
			case .authorized: result = permissionResponse("granted")
			case .notDetermined: result = permissionResponse("undetermined")
			default: result = permissionResponse("denied")
			}
			result["accessPrivileges"] = status == .authorized ? "all" : "none"
		}
		return result
	}

	private static func require() throws {
		guard permission()["granted"] as? Bool == true else {
			throw ModuleError("ERR_CONTACTS_PERMISSION", "CONTACTS permission is required")
		}
	}

	private func mutableContact(_ id: String, keys: [CNKeyDescriptor] = [CNContactIdentifierKey as CNKeyDescriptor]) throws -> CNMutableContact {
		let contact = try store.unifiedContact(withIdentifier: id, keysToFetch: keys)
		guard let mutable = contact.mutableCopy() as? CNMutableContact else {
			throw ModuleError("ERR_CONTACT_NOT_FOUND", "The contact could not be loaded")
		}
		return mutable
	}

	private func mutableGroup(_ id: String) throws -> CNMutableGroup {
		let groups = try store.groups(matching: CNGroup.predicateForGroups(withIdentifiers: [id]))
		guard let group = groups.first?.mutableCopy() as? CNMutableGroup else {
			throw ModuleError("ERR_CONTACT_GROUP_NOT_FOUND", "No group has id \(id)")
		}
		return group
	}

	private func select(_ query: ContactsQuery, keys: [CNKeyDescriptor]) throws -> [CNContact] {
		let request = CNContactFetchRequest(keysToFetch: keys)
		request.unifyResults = query.rawContacts != true
		switch query.sort {
		case "firstName": request.sortOrder = .givenName
		case "lastName": request.sortOrder = .familyName
		default: break
		}
		if let ids = query.id { request.predicate = CNContact.predicateForContacts(withIdentifiers: ids) }
		else if let id = query.groupId { request.predicate = CNContact.predicateForContactsInGroup(withIdentifier: id) }
		else if let id = query.containerId { request.predicate = CNContact.predicateForContactsInContainer(withIdentifier: id) }
		else if let name = query.name, !name.isEmpty { request.predicate = CNContact.predicateForContacts(matchingName: name) }
		var contacts: [CNContact] = []
		try store.enumerateContacts(with: request) { contact, _ in contacts.append(contact) }
		return contacts
	}

	private var cache: URL {
		FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("Contacts")
	}

	private func page(_ query: ContactsQuery) throws -> [String: Any] {
		try Self.require()
		let contacts = try select(query, keys: getDescriptors(for: query.fields))
		let offset = min(contacts.count, max(0, query.pageOffset ?? 0))
		let count = min(contacts.count - offset, max(0, query.pageSize ?? contacts.count))
		try FileManager.default.createDirectory(at: cache, withIntermediateDirectories: true)
		let data = try contacts[offset..<(offset + count)].map {
			try serializeContact(person: $0, keys: contactKeysToFetch(from: query.fields), directory: cache)
		}
		return ["data": data, "total": contacts.count, "hasNextPage": offset + count < contacts.count, "hasPreviousPage": offset > 0]
	}

	private func vCard(_ query: ContactsQuery) throws -> URL? {
		let contacts = try select(query, keys: [CNContactVCardSerialization.descriptorForRequiredKeys()])
		guard !contacts.isEmpty else { return nil }
		try FileManager.default.createDirectory(at: cache, withIntermediateDirectories: true)
		let url = cache.appendingPathComponent(UUID().uuidString + ".vcf")
		try CNContactVCardSerialization.data(with: contacts).write(to: url, options: .atomic)
		return url
	}

	@MainActor private func share(_ id: String, message: String?) async throws {
		try Self.require()
		guard let controller else { throw ModuleError("ERR_CONTACTS_SHARE", "No presenter is available") }
		let data = try CNContactVCardSerialization.data(with: [
			store.unifiedContact(withIdentifier: id, keysToFetch: [CNContactVCardSerialization.descriptorForRequiredKeys()])
		])
		try FileManager.default.createDirectory(at: cache, withIntermediateDirectories: true)
		let url = cache.appendingPathComponent(UUID().uuidString + ".vcf")
		try data.write(to: url, options: .atomic)
		let activity = UIActivityViewController(activityItems: [url] + (message.map { [$0 as Any] } ?? []), applicationActivities: nil)
		activity.popoverPresentationController?.sourceView = controller.view
		await withCheckedContinuation { continuation in
			activity.completionWithItemsHandler = { _, _, _, _ in
				try? FileManager.default.removeItem(at: url)
				continuation.resume()
			}
			controller.present(activity, animated: true)
		}
	}

	@MainActor private func presentForm(_ args: Args) async throws {
		guard let controller, form == nil else { throw ModuleError("ERR_CONTACTS_FORM", "No contact form presenter is available") }
		let opts = try FormOptions(args.options(2))
		let id = try args.stringOrNil(0)
		let person: CNMutableContact
		if let id { person = try mutableContact(id, keys: [CNContactViewController.descriptorForRequiredKeys()]) }
		else { person = CNMutableContact() }
		if args[1] != nil { try mutateContact(person, with: Contact(args.options(1))) }
		let screen = id == nil || opts.isNew == true ? CNContactViewController(forNewContact: person) : CNContactViewController(for: person)
		screen.contactStore = store
		screen.delegate = self
		screen.message = opts.message
		screen.alternateName = opts.alternateName
		screen.allowsEditing = opts.allowsEditing ?? true
		screen.allowsActions = opts.allowsActions ?? true
		screen.shouldShowLinkedContacts = opts.shouldShowLinkedContacts ?? false
		screen.displayedPropertyKeys = opts.displayedPropertyKeys
		if let id = opts.groupId { screen.parentGroup = try mutableGroup(id) }
		screen.navigationItem.leftBarButtonItem = UIBarButtonItem(
			title: opts.cancelButtonTitle ?? "Cancel", style: .plain, target: self, action: #selector(closeForm)
		)
		let navigation = UINavigationController(rootViewController: screen)
		navigation.presentationController?.delegate = self
		form = navigation
		try await withCheckedThrowingContinuation { continuation in
			formAnswer = continuation
			controller.present(navigation, animated: opts.preventAnimation != true)
		}
	}

	@MainActor private func presentPicker() async throws -> [String: Any]? {
		guard let controller, picker == nil else { throw ModuleError("ERR_CONTACTS_PICKER", "No contact picker presenter is available") }
		let view = CNContactPickerViewController()
		view.delegate = self
		picker = view
		return try await withCheckedThrowingContinuation { continuation in
			contactAnswer = continuation
			controller.present(view, animated: true)
		}
	}

	@MainActor private func presentAccessPicker() async throws -> [String] {
		guard #available(iOS 18.0, *) else { throw ModuleError("ERR_UNAVAILABLE", "The contact access picker requires iOS 18") }
		guard let controller, accessHost == nil else { throw ModuleError("ERR_CONTACTS_PICKER", "No contact access picker presenter is available") }
		let view = UIHostingController(rootView: AccessPicker { [weak self] ids in
			DispatchQueue.main.async { self?.finishAccess(ids) }
		})
		accessHost = view
		return try await withCheckedThrowingContinuation { continuation in
			accessAnswer = continuation
			controller.addChild(view)
			controller.view.addSubview(view.view)
			view.didMove(toParent: controller)
		}
	}

	private func finishAccess(_ ids: [String]) {
		accessHost?.willMove(toParent: nil)
		accessHost?.view.removeFromSuperview()
		accessHost?.removeFromParent()
		accessHost = nil
		accessAnswer?.resume(returning: ids)
		accessAnswer = nil
	}

	func contactPicker(_ picker: CNContactPickerViewController, didSelect contact: CNContact) {
		do {
			try FileManager.default.createDirectory(at: cache, withIntermediateDirectories: true)
			contactAnswer?.resume(returning: try serializeContact(person: contact, keys: nil, directory: cache))
		} catch { contactAnswer?.resume(throwing: error) }
		contactAnswer = nil
		self.picker = nil
	}

	func contactPickerDidCancel(_ picker: CNContactPickerViewController) {
		contactAnswer?.resume(returning: nil)
		contactAnswer = nil
		self.picker = nil
	}

	func contactViewController(_ viewController: CNContactViewController, didCompleteWith contact: CNContact?) { closeForm() }
	func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { closeForm() }

	@objc private func closeForm() {
		form?.dismiss(animated: true)
		form = nil
		formAnswer?.resume()
		formAnswer = nil
	}

	override func onObserve(_ event: String, observed: Bool) {
		guard event == "onContactsChange" else { return }
		if let observer { NotificationCenter.default.removeObserver(observer) }
		observer = nil
		if observed {
			observer = NotificationCenter.default.addObserver(forName: .CNContactStoreDidChange, object: nil, queue: .main) { [weak self] _ in
				self?.emit(event)
			}
		}
	}

	override func onDestroy() {
		onObserve("onContactsChange", observed: false)
		closeForm()
		picker?.dismiss(animated: false)
		if let picker { contactPickerDidCancel(picker) }
		finishAccess([])
	}
}

@available(iOS 18.0, *)
private struct AccessPicker: View {
	@State private var presented = false
	let completion: ([String]) -> Void
	var body: some View {
		EmptyView()
			.contactAccessPicker(isPresented: $presented) { ids in completion(ids) }
			.onAppear { presented = true }
	}
}
