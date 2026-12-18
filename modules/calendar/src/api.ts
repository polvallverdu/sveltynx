/// <reference lib="dom" />
import { NativeError, type PermissionResponse } from "sveltynx/module";
import type {
	Attendee,
	Calendar,
	CalendarDialogParams,
	DialogEventResult,
	Event,
	OpenEventDialogResult,
	OpenEventPresentationOptions,
	PresentationOptions,
	RecurringEventOptions,
	Reminder,
	ReminderStatus,
	Source,
} from "./types.js";

/**
 * What a platform can do. A function it does not have is missing here, and Expo then says
 * that it is not available. Android has no reminders, sources or default calendar.
 */
export type Native = {
	platform: string;
	has(name: string): boolean;
	call<T>(name: string, ...args: unknown[]): Promise<T>;
	callSync(name: string, ...args: unknown[]): void;
};

const stringifyIfDate = <T>(date: Date | T): string | T =>
	date instanceof Date ? date.toISOString() : date;

/** Dates go as text, like in Expo. */
export function stringifyDateValues<T>(value: T): T {
	if (value === null || typeof value !== "object" || value instanceof Date) return value;
	if (Array.isArray(value)) return value.map(stringifyDateValues) as T;
	const copy: Record<string, unknown> = {};
	for (const [key, item] of Object.entries(value)) {
		copy[key] =
			item !== null && typeof item === "object" && !(item instanceof Date)
				? stringifyDateValues(item)
				: stringifyIfDate(item);
	}
	return copy as T;
}

/** The error that Expo gives when the platform does not have a function. */
export const unavailable = (platform: string, name: string) =>
	new NativeError(
		"ERR_UNAVAILABLE",
		`The method or property Calendar.${name} is not available on ${platform}, are you sure you've linked all the native dependencies properly?`,
	);

export function createCalendarApi(native: Native) {
	const need = (name: string, as = name) => {
		if (!native.has(name)) throw unavailable(native.platform, as);
	};
	const call = <T>(name: string, ...args: unknown[]) => native.call<T>(name, ...args);

	async function createEventInCalendarAsync(
		eventData: Omit<Partial<Event>, "id"> = {},
		presentationOptions?: PresentationOptions,
	): Promise<DialogEventResult> {
		need("createEventInCalendarAsync");
		if ((eventData as { id?: string }).id) {
			console.warn(
				"You attempted to create an event with an id. Event ids are assigned by the system.",
			);
		}
		return call("createEventInCalendarAsync", {
			...stringifyDateValues(eventData),
			...presentationOptions,
		});
	}

	async function openEventInCalendarAsync(
		params: CalendarDialogParams,
		presentationOptions?: OpenEventPresentationOptions,
	): Promise<OpenEventDialogResult> {
		need("openEventInCalendarAsync");
		if (!params.id) {
			throw new Error(
				"openEventInCalendarAsync must be called with an id (string) of the target event",
			);
		}
		return call(
			"openEventInCalendarAsync",
			stringifyDateValues({ ...params, ...presentationOptions }),
		);
	}

	async function editEventInCalendarAsync(
		params: CalendarDialogParams,
		presentationOptions?: PresentationOptions,
	): Promise<DialogEventResult> {
		need("editEventInCalendarAsync");
		if (!params.id) {
			throw new Error(
				"editEventInCalendarAsync must be called with an id (string) of the target event",
			);
		}
		return call(
			"editEventInCalendarAsync",
			stringifyDateValues({ ...params, ...presentationOptions }),
		);
	}

	async function isAvailableAsync(): Promise<boolean> {
		return native.has("getCalendarsAsync");
	}

	async function getCalendarsAsync(entityType?: string): Promise<Calendar[]> {
		need("getCalendarsAsync");
		return call("getCalendarsAsync", entityType || null);
	}

	async function createCalendarAsync(details: Partial<Calendar> = {}): Promise<string> {
		need("saveCalendarAsync", "createCalendarAsync");
		return call("saveCalendarAsync", { ...details, id: undefined });
	}

	async function updateCalendarAsync(id: string, details: Partial<Calendar> = {}): Promise<string> {
		need("saveCalendarAsync", "updateCalendarAsync");
		if (!id) {
			throw new Error(
				"updateCalendarAsync must be called with an id (string) of the target calendar",
			);
		}
		const readOnly =
			native.platform === "android"
				? [
						"source",
						"color",
						"allowsModifications",
						"allowedAvailabilities",
						"isPrimary",
						"ownerAccount",
						"timeZone",
						"allowedReminders",
						"allowedAttendeeTypes",
						"accessLevel",
					]
				: ["source", "type", "entityType", "allowsModifications", "allowedAvailabilities"];
		if (readOnly.some((key) => Object.hasOwn(details, key))) {
			console.warn(
				"updateCalendarAsync was called with one or more read-only properties, which will not be updated",
			);
		}
		return call("saveCalendarAsync", { ...details, id });
	}

	async function deleteCalendarAsync(id: string): Promise<void> {
		need("deleteCalendarAsync");
		if (!id) {
			throw new Error(
				"deleteCalendarAsync must be called with an id (string) of the target calendar",
			);
		}
		return call("deleteCalendarAsync", id);
	}

	async function getEventsAsync(
		calendarIds: string[],
		startDate: Date,
		endDate: Date,
	): Promise<Event[]> {
		need("getEventsAsync");
		if (!startDate) {
			throw new Error("getEventsAsync must be called with a startDate (date) to search for events");
		}
		if (!endDate) {
			throw new Error("getEventsAsync must be called with an endDate (date) to search for events");
		}
		if (!calendarIds?.length) {
			throw new Error(
				"getEventsAsync must be called with a non-empty array of calendarIds to search",
			);
		}
		return call(
			"getEventsAsync",
			stringifyIfDate(startDate),
			stringifyIfDate(endDate),
			calendarIds,
		);
	}

	async function getEventAsync(
		id: string,
		recurringEventOptions: RecurringEventOptions = {},
	): Promise<Event> {
		need("getEventByIdAsync", "getEventAsync");
		if (!id)
			throw new Error("getEventAsync must be called with an id (string) of the target event");
		return native.platform === "ios" || native.platform === "desktop"
			? call("getEventByIdAsync", id, stringifyIfDate(recurringEventOptions.instanceStartDate))
			: call("getEventByIdAsync", id);
	}

	async function createEventAsync(
		calendarId: string,
		eventData: Omit<Partial<Event>, "id" | "organizer"> = {},
	): Promise<string> {
		need("saveEventAsync", "createEventAsync");
		if (!calendarId) {
			throw new Error("createEventAsync must be called with an id (string) of the target calendar");
		}
		const { id, ...details } = eventData as Partial<Event>;
		if (id) {
			console.warn(
				"You attempted to create an event with an id. Event ids are assigned by the system.",
			);
		}
		if (native.platform === "android") {
			if (!details.startDate) throw new Error("createEventAsync requires a startDate (Date)");
			if (!details.endDate) throw new Error("createEventAsync requires an endDate (Date)");
		}
		return call("saveEventAsync", stringifyDateValues({ ...details, calendarId }), {});
	}

	async function updateEventAsync(
		id: string,
		details: Omit<Partial<Event>, "id"> = {},
		recurringEventOptions: RecurringEventOptions = {},
	): Promise<string> {
		need("saveEventAsync", "updateEventAsync");
		if (!id)
			throw new Error("updateEventAsync must be called with an id (string) of the target event");
		if (
			native.platform === "ios" &&
			[
				"creationDate",
				"lastModifiedDate",
				"originalStartDate",
				"isDetached",
				"status",
				"organizer",
			].some((key) => Object.hasOwn(details, key))
		) {
			console.warn(
				"updateEventAsync was called with one or more read-only properties, which will not be updated",
			);
		}
		const { futureEvents = false, instanceStartDate } = recurringEventOptions;
		return call("saveEventAsync", stringifyDateValues({ ...details, id, instanceStartDate }), {
			futureEvents,
		});
	}

	async function deleteEventAsync(
		id: string,
		recurringEventOptions: RecurringEventOptions = {},
	): Promise<void> {
		need("deleteEventAsync");
		if (!id)
			throw new Error("deleteEventAsync must be called with an id (string) of the target event");
		const { futureEvents = false, instanceStartDate } = recurringEventOptions;
		return call("deleteEventAsync", stringifyDateValues({ id, instanceStartDate }), {
			futureEvents,
		});
	}

	async function getAttendeesForEventAsync(
		id: string,
		recurringEventOptions: RecurringEventOptions = {},
	): Promise<Attendee[]> {
		need("getAttendeesForEventAsync");
		if (!id) {
			throw new Error(
				"getAttendeesForEventAsync must be called with an id (string) of the target event",
			);
		}
		const { instanceStartDate } = recurringEventOptions;
		// EventKit takes an object with the ID and optional occurrence date.
		return call(
			"getAttendeesForEventAsync",
			native.platform === "ios" || native.platform === "desktop"
				? stringifyDateValues({ id, instanceStartDate })
				: id,
		);
	}

	async function createAttendeeAsync(
		eventId: string,
		details: Partial<Attendee> = {},
	): Promise<string> {
		need("saveAttendeeForEventAsync", "createAttendeeAsync");
		if (!eventId) {
			throw new Error("createAttendeeAsync must be called with an id (string) of the target event");
		}
		if (!details.email) throw new Error("createAttendeeAsync requires an email (string)");
		if (!details.role) throw new Error("createAttendeeAsync requires a role (string)");
		if (!details.type) throw new Error("createAttendeeAsync requires a type (string)");
		if (!details.status) throw new Error("createAttendeeAsync requires a status (string)");
		return call("saveAttendeeForEventAsync", { ...details, id: undefined }, eventId);
	}

	async function updateAttendeeAsync(id: string, details: Partial<Attendee> = {}): Promise<string> {
		need("saveAttendeeForEventAsync", "updateAttendeeAsync");
		if (!id) {
			throw new Error("updateAttendeeAsync must be called with an id (string) of the target event");
		}
		return call("saveAttendeeForEventAsync", { ...details, id }, null);
	}

	async function getDefaultCalendarAsync(): Promise<Calendar> {
		need("getDefaultCalendarAsync");
		return call("getDefaultCalendarAsync");
	}

	async function deleteAttendeeAsync(id: string): Promise<void> {
		need("deleteAttendeeAsync");
		if (!id) {
			throw new Error("deleteAttendeeAsync must be called with an id (string) of the target event");
		}
		return call("deleteAttendeeAsync", id);
	}

	async function getRemindersAsync(
		calendarIds: (string | null)[],
		status: ReminderStatus | null,
		startDate: Date | null,
		endDate: Date | null,
	): Promise<Reminder[]> {
		need("getRemindersAsync");
		if (status && !startDate) {
			throw new Error(
				"getRemindersAsync must be called with a startDate (date) to search for reminders",
			);
		}
		if (status && !endDate) {
			throw new Error(
				"getRemindersAsync must be called with an endDate (date) to search for reminders",
			);
		}
		if (!calendarIds?.length) {
			throw new Error(
				"getRemindersAsync must be called with a non-empty array of calendarIds to search",
			);
		}
		return call(
			"getRemindersAsync",
			startDate ? stringifyIfDate(startDate) : null,
			endDate ? stringifyIfDate(endDate) : null,
			calendarIds,
			status || null,
		);
	}

	async function getReminderAsync(id: string): Promise<Reminder> {
		need("getReminderByIdAsync", "getReminderAsync");
		if (!id)
			throw new Error("getReminderAsync must be called with an id (string) of the target reminder");
		return call("getReminderByIdAsync", id);
	}

	async function createReminderAsync(
		calendarId: string | null,
		reminder: Reminder = {},
	): Promise<string> {
		need("saveReminderAsync", "createReminderAsync");
		const { id: _id, ...details } = reminder;
		return call(
			"saveReminderAsync",
			stringifyDateValues({ ...details, calendarId: calendarId === null ? undefined : calendarId }),
		);
	}

	async function updateReminderAsync(id: string, details: Reminder = {}): Promise<string> {
		need("saveReminderAsync", "updateReminderAsync");
		if (!id) {
			throw new Error(
				"updateReminderAsync must be called with an id (string) of the target reminder",
			);
		}
		if (Object.hasOwn(details, "creationDate") || Object.hasOwn(details, "lastModifiedDate")) {
			console.warn(
				"updateReminderAsync was called with one or more read-only properties, which will not be updated",
			);
		}
		return call("saveReminderAsync", stringifyDateValues({ ...details, id }));
	}

	async function deleteReminderAsync(id: string): Promise<void> {
		need("deleteReminderAsync");
		if (!id) {
			throw new Error(
				"deleteReminderAsync must be called with an id (string) of the target reminder",
			);
		}
		return call("deleteReminderAsync", id);
	}

	async function getSourcesAsync(): Promise<Source[]> {
		need("getSourcesAsync");
		return call("getSourcesAsync");
	}

	async function getSourceAsync(id: string): Promise<Source> {
		need("getSourceByIdAsync", "getSourceAsync");
		if (!id)
			throw new Error("getSourceAsync must be called with an id (string) of the target source");
		return call("getSourceByIdAsync", id);
	}

	/** Only on Android. */
	function openEventInCalendar(id: string): void {
		if (!native.has("openEventInCalendar")) {
			console.warn(`openEventInCalendar is not available on platform: ${native.platform}`);
			return;
		}
		if (!id) {
			throw new Error("openEventInCalendar must be called with an id (string) of the target event");
		}
		native.callSync("openEventInCalendar", id);
	}

	async function getCalendarPermissionsAsync(): Promise<PermissionResponse> {
		need("getCalendarPermissionsAsync");
		return call("getCalendarPermissionsAsync");
	}

	async function getRemindersPermissionsAsync(): Promise<PermissionResponse> {
		need("getRemindersPermissionsAsync");
		return call("getRemindersPermissionsAsync");
	}

	async function requestCalendarPermissionsAsync(): Promise<PermissionResponse> {
		need("requestCalendarPermissionsAsync");
		return call("requestCalendarPermissionsAsync");
	}

	async function requestRemindersPermissionsAsync(): Promise<PermissionResponse> {
		need("requestRemindersPermissionsAsync");
		return call("requestRemindersPermissionsAsync");
	}

	/** @deprecated Use `requestCalendarPermissionsAsync`. */
	async function requestPermissionsAsync(): Promise<PermissionResponse> {
		console.warn(
			"requestPermissionsAsync is deprecated. Use requestCalendarPermissionsAsync instead.",
		);
		return requestCalendarPermissionsAsync();
	}

	return {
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
	};
}
