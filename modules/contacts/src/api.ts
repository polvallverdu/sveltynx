/// <reference lib="dom" />
import { NativeError, type PermissionResponse, type Subscription } from "sveltynx/module";
import {
	type Contact,
	type ContactQuery,
	type ContactResponse,
	type ContactsPermissionResponse,
	type Container,
	type ContainerQuery,
	type ExistingContact,
	type FieldType,
	type FormOptions,
	type Group,
	type GroupQuery,
	onContactsChangeEventName,
	type ShareOptions,
} from "./types.js";

/**
 * What a platform can do. A function it does not have is missing here, and Expo then says that it
 * is not available. Android has no groups or containers, and the browser has only the permissions.
 */
export type Native = {
	platform: string;
	has(name: string): boolean;
	call<T>(name: string, ...args: unknown[]): Promise<T>;
	listen(event: string, listener: () => void): Subscription;
};

export const unavailable = (platform: string, name: string) =>
	new NativeError(
		"ERR_UNAVAILABLE",
		`The method or property Contacts.${name} is not available on ${platform}, are you sure you've linked all the native dependencies properly?`,
	);

export function createContactsApi(native: Native) {
	const need = (name: string) => {
		if (!native.has(name)) throw unavailable(native.platform, name);
	};
	const call = <T>(name: string, ...args: unknown[]) => native.call<T>(name, ...args);

	async function isAvailableAsync(): Promise<boolean> {
		return native.has("getContactsAsync");
	}

	async function hasContactsAsync(): Promise<boolean> {
		need("hasContactsAsync");
		return call("hasContactsAsync");
	}

	async function shareContactAsync(
		contactId: string,
		message: string,
		_shareOptions: ShareOptions = {},
	): Promise<unknown> {
		need("shareContactAsync");
		return call("shareContactAsync", contactId, message);
	}

	async function getContactsAsync(contactQuery: ContactQuery = {}): Promise<ContactResponse> {
		need("getContactsAsync");
		return call("getContactsAsync", contactQuery);
	}

	async function getPagedContactsAsync(contactQuery: ContactQuery = {}): Promise<ContactResponse> {
		const { pageSize, ...rest } = contactQuery;
		if (pageSize && pageSize <= 0) {
			throw new Error("Error: Contacts.getPagedContactsAsync: `pageSize` must be greater than 0");
		}
		return getContactsAsync({ ...rest, pageSize });
	}

	async function getContactByIdAsync(
		id: string,
		fields?: FieldType[],
	): Promise<ExistingContact | undefined> {
		need("getContactsAsync");
		if (id == null) throw new Error("Error: Contacts.getContactByIdAsync: id is required");
		const results = await call<ContactResponse>("getContactsAsync", {
			pageSize: 1,
			pageOffset: 0,
			fields,
			id,
		});
		return results?.data?.length > 0 ? results.data[0] : undefined;
	}

	async function addContactAsync(contact: Contact, containerId?: string): Promise<string> {
		need("addContactAsync");
		return call("addContactAsync", contact, containerId ?? null);
	}

	async function updateContactAsync(
		contact: { id: string } & Partial<ExistingContact>,
	): Promise<string> {
		need("updateContactAsync");
		return call("updateContactAsync", contact);
	}

	async function removeContactAsync(contactId: string): Promise<unknown> {
		need("removeContactAsync");
		return call("removeContactAsync", contactId);
	}

	async function writeContactToFileAsync(
		contactQuery: ContactQuery = {},
	): Promise<string | undefined> {
		need("writeContactToFileAsync");
		return call("writeContactToFileAsync", contactQuery);
	}

	async function presentFormAsync(
		contactId?: string | null,
		contact?: Contact | null,
		formOptions: FormOptions = {},
	): Promise<unknown> {
		need("presentFormAsync");
		return call("presentFormAsync", contactId ?? null, contact ?? null, formOptions);
	}

	/** Only on iOS. */
	async function addExistingGroupToContainerAsync(
		groupId: string,
		containerId: string,
	): Promise<unknown> {
		need("addExistingGroupToContainerAsync");
		return call("addExistingGroupToContainerAsync", groupId, containerId);
	}

	async function getDefaultContainerIdAsync(): Promise<string> {
		need("getDefaultContainerIdentifierAsync");
		return call("getDefaultContainerIdentifierAsync");
	}

	/** Only on iOS. */
	async function createGroupAsync(name?: string, containerId?: string): Promise<string> {
		need("createGroupAsync");
		const groupName = name || (native.platform === "desktop" ? "" : globalThis.crypto.randomUUID());
		return call("createGroupAsync", groupName, containerId ?? (await getDefaultContainerIdAsync()));
	}

	/** Only on iOS. */
	async function updateGroupNameAsync(groupName: string, groupId: string): Promise<unknown> {
		need("updateGroupNameAsync");
		return call("updateGroupNameAsync", groupName, groupId);
	}

	/** Only on iOS. */
	async function removeGroupAsync(groupId: string): Promise<unknown> {
		need("removeGroupAsync");
		return call("removeGroupAsync", groupId);
	}

	/** Only on iOS. */
	async function addExistingContactToGroupAsync(
		contactId: string,
		groupId: string,
	): Promise<unknown> {
		need("addExistingContactToGroupAsync");
		return call("addExistingContactToGroupAsync", contactId, groupId);
	}

	/** Only on iOS. */
	async function removeContactFromGroupAsync(contactId: string, groupId: string): Promise<unknown> {
		need("removeContactFromGroupAsync");
		return call("removeContactFromGroupAsync", contactId, groupId);
	}

	/** Only on iOS. */
	async function getGroupsAsync(groupQuery: GroupQuery): Promise<Group[]> {
		need("getGroupsAsync");
		return call("getGroupsAsync", groupQuery);
	}

	/** The contact that the person picks in the contacts app, or `null` if they pick none. */
	async function presentContactPickerAsync(): Promise<ExistingContact | null> {
		need("presentContactPickerAsync");
		return call("presentContactPickerAsync");
	}

	/** Only on iOS. */
	async function getContainersAsync(containerQuery: ContainerQuery): Promise<Container[]> {
		need("getContainersAsync");
		return call("getContainersAsync", containerQuery);
	}

	async function getPermissionsAsync(): Promise<ContactsPermissionResponse> {
		need("getPermissionsAsync");
		return call("getPermissionsAsync");
	}

	async function requestPermissionsAsync(): Promise<ContactsPermissionResponse> {
		need("requestPermissionsAsync");
		return call("requestPermissionsAsync");
	}

	/** Only on iOS 18. */
	async function presentAccessPickerAsync(): Promise<string[]> {
		need("presentAccessPickerAsync");
		return call("presentAccessPickerAsync");
	}

	/** Calls `listener` when a contact is added, changed or removed. It needs the permission to read them. */
	function addContactsChangeListener(listener: () => void): Subscription {
		if (!native.has("addListener")) throw unavailable(native.platform, "addContactChangeListener");
		return native.listen(onContactsChangeEventName, listener);
	}

	return {
		isAvailableAsync,
		hasContactsAsync,
		shareContactAsync,
		getContactsAsync,
		getPagedContactsAsync,
		getContactByIdAsync,
		addContactAsync,
		updateContactAsync,
		removeContactAsync,
		writeContactToFileAsync,
		presentFormAsync,
		addExistingGroupToContainerAsync,
		createGroupAsync,
		updateGroupNameAsync,
		removeGroupAsync,
		addExistingContactToGroupAsync,
		removeContactFromGroupAsync,
		getGroupsAsync,
		presentContactPickerAsync,
		getDefaultContainerIdAsync,
		getContainersAsync,
		getPermissionsAsync,
		requestPermissionsAsync,
		presentAccessPickerAsync,
		addContactsChangeListener,
	};
}

export type { PermissionResponse };
