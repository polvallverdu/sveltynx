import { Permission, type PermissionResponse, PermissionStatus } from "sveltynx/module";
import { createCalendarApi } from "./api.js";

export { type PermissionResponse, PermissionStatus } from "sveltynx/module";
export * from "./types.js";

const noPermission: PermissionResponse = {
	status: PermissionStatus.UNDETERMINED,
	canAskAgain: true,
	granted: false,
	expires: "never",
};

/** The browser has no calendar. As in Expo, only the permission functions are there, and they never grant. */
const PERMISSIONS = new Set([
	"getCalendarPermissionsAsync",
	"requestCalendarPermissionsAsync",
	"getRemindersPermissionsAsync",
	"requestRemindersPermissionsAsync",
]);

export const {
	createEventInCalendarAsync,
	openEventInCalendarAsync,
	editEventInCalendarAsync,
	isAvailableAsync,
	getCalendarsAsync,
	createCalendarAsync,
	updateCalendarAsync,
	deleteCalendarAsync,
	getEventsAsync,
	getEventAsync,
	createEventAsync,
	updateEventAsync,
	deleteEventAsync,
	getAttendeesForEventAsync,
	createAttendeeAsync,
	updateAttendeeAsync,
	getDefaultCalendarAsync,
	deleteAttendeeAsync,
	getRemindersAsync,
	getReminderAsync,
	createReminderAsync,
	updateReminderAsync,
	deleteReminderAsync,
	getSourcesAsync,
	getSourceAsync,
	openEventInCalendar,
	requestPermissionsAsync,
	getCalendarPermissionsAsync,
	getRemindersPermissionsAsync,
	requestCalendarPermissionsAsync,
	requestRemindersPermissionsAsync,
} = createCalendarApi({
	platform: "web",
	has: (name) => PERMISSIONS.has(name),
	call: async <T>() => noPermission as T,
	callSync() {},
});

/** The permission to read and change the calendars. Read `granted` or `current` in a component, and call `request()`. */
export class CalendarPermission extends Permission {
	constructor() {
		super({ get: getCalendarPermissionsAsync, request: requestCalendarPermissionsAsync });
	}
}

/** The permission of the reminders, which only iOS has: on Android it stays unknown. Read `granted` or `current` in a component, and call `request()`. */
export class RemindersPermission extends Permission {
	constructor() {
		super({ get: getRemindersPermissionsAsync, request: requestRemindersPermissionsAsync });
	}
}
