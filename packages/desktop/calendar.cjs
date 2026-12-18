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
	function call(method, args) {
		return new Promise((resolve, reject) => {
			controls.calendarRequest(
				window.getNativeWindowHandle(),
				JSON.stringify({ method, args }),
				(error, response) => {
					try {
						if (error) throw new Error(error);
						const result = JSON.parse(response);
						if (result.error) {
							throw Object.assign(new Error(result.error.message), {
								nativeCode: result.error.code,
							});
						}
						resolve(result.value);
					} catch (cause) {
						reject(cause);
					}
				},
			);
		});
	}

	return {
		constants: { methods: calendarMethods },
		methods: new Map(calendarMethods.map((method) => [method, (...args) => call(method, args)])),
		close() {},
	};
}

module.exports = { createCalendar };
