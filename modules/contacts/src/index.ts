import { device } from "sveltynx/device";
import { type NativeValue, nativeModule, Permission } from "sveltynx/module";
import { createContactsApi } from "./api.js";

export { type PermissionResponse, PermissionStatus } from "sveltynx/module";
export * from "./types.js";

const contacts = nativeModule("Contacts");
const desktopMethods =
	device.platform === "desktop"
		? new Set(contacts.isAvailable ? contacts.call<string[]>("methods") : [])
		: undefined;

/** What Android has. Expo's Android has no groups and no containers. iOS is done by someone else. */
const ANDROID = new Set([
	"getPermissionsAsync",
	"requestPermissionsAsync",
	"getContactsAsync",
	"hasContactsAsync",
	"addContactAsync",
	"updateContactAsync",
	"removeContactAsync",
	"shareContactAsync",
	"writeContactToFileAsync",
	"presentFormAsync",
	"presentContactPickerAsync",
	"addListener",
]);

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
	platform: device.platform,
	has: (name) => desktopMethods?.has(name) ?? (device.platform !== "android" || ANDROID.has(name)),
	call: (name, ...args) => contacts.callAsync(name, ...(args as NativeValue[])),
	listen: (event, listener) => contacts.on(event, () => listener()),
});

/** The permission to read and change the contacts. Read `granted` or `current` in a component, and call `request()`. */
export class ContactsPermission extends Permission {
	constructor() {
		super({ get: getPermissionsAsync, request: requestPermissionsAsync });
	}
}
