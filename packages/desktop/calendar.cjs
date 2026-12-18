const { bindWindowRequest } = require("./window-module.cjs");

const calendarMethods = [
	"getCalendarPermissionsAsync",
	"requestCalendarPermissionsAsync",
	"getRemindersPermissionsAsync",
	"requestRemindersPermissionsAsync",
	"getCalendarsAsync",
	"getDefaultCalendarAsync",
	"saveCalendarAsync",
	"deleteCalendarAsync",
	"getSourcesAsync",
	"getSourceByIdAsync",
	"getEventsAsync",
	"getEventByIdAsync",
	"saveEventAsync",
	"deleteEventAsync",
	"getAttendeesForEventAsync",
	"getRemindersAsync",
	"getReminderByIdAsync",
	"saveReminderAsync",
	"deleteReminderAsync",
	"createEventInCalendarAsync",
	"openEventInCalendarAsync",
	"editEventInCalendarAsync",
];

function createCalendar(window, controls) {
	const request = bindWindowRequest(window, controls.calendarRequest.bind(controls));

	return {
		constants: { methods: calendarMethods },
		methods: new Map(
			calendarMethods.map((method) => [method, (...args) => request({ method, args })]),
		),
		close() {},
	};
}

module.exports = { createCalendar };
