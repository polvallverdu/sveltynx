import { Permission, type PermissionResponse, PermissionStatus } from "sveltynx/module";
import { createContactsApi } from "./api.js";

export { type PermissionResponse, PermissionStatus } from "sveltynx/module";
export * from "./types.js";

const noPermission: PermissionResponse = {
	status: PermissionStatus.UNDETERMINED,
	canAskAgain: true,
	granted: false,
	expires: "never",
};

/** The browser has no contacts. As in Expo, only the permission functions are there, and they never grant. */
const PERMISSIONS = new Set(["getPermissionsAsync", "requestPermissionsAsync"]);

export const {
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
} = createContactsApi({
	platform: "web",
	has: (name) => PERMISSIONS.has(name),
	call: async <T>() => noPermission as T,
	listen: () => ({ remove() {} }),
});

/** The permission to read and change the contacts. Read `granted` or `current` in a component, and call `request()`. */
export class ContactsPermission extends Permission {
	constructor() {
		super({ get: getPermissionsAsync, request: requestPermissionsAsync });
	}
}
