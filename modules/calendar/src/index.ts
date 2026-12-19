import { device } from "sveltynx/device";
import { type NativeValue, nativeModule, Permission } from "sveltynx/module";
import { createCalendarApi } from "./api.js";

export {
	type PermissionResponse,
	PermissionStatus,
} from "sveltynx/module";
export * from "./types.js";

const calendar = nativeModule("Calendar");
const desktopMethods =
	device.platform === "desktop"
		? new Set(calendar.isAvailable ? calendar.call<string[]>("methods") : [])
		: undefined;

/** What Android has. Expo's Android has no reminders, no sources and no default calendar. */
const ANDROID = new Set([
	"getCalendarsAsync",
	"saveCalendarAsync",
	"deleteCalendarAsync",
	"getEventsAsync",
	"getEventByIdAsync",
	"saveEventAsync",
	"deleteEventAsync",
	"getAttendeesForEventAsync",
	"saveAttendeeForEventAsync",
	"deleteAttendeeAsync",
	"createEventInCalendarAsync",
	"openEventInCalendarAsync",
	"editEventInCalendarAsync",
	"openEventInCalendar",
	"getCalendarPermissionsAsync",
	"requestCalendarPermissionsAsync",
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
	platform: device.platform,
	has: (name) => desktopMethods?.has(name) ?? (device.platform !== "android" || ANDROID.has(name)),
	call: (name, ...args) => calendar.callAsync(name, ...(args as NativeValue[])),
	callSync: (name, ...args) => {
		calendar.call(name, ...(args as NativeValue[]));
	},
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
