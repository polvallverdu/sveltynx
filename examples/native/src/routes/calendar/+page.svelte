<script lang="ts">
	import * as Calendar from '@sveltynx/calendar';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { Button, Text } from '@sveltynx/kit/components';
	import { equal, fails, later, waitFor } from '#lib/checks.ts';

	let said = $state('Nothing asked yet');
	const note = (text: string) => {
		said = text;
		console.info(`CHECK NOTE ${text}`);
	};
	let granted = false;
	const isAndroid = device.platform === 'android';

	const HOUR = 3600_000;
	const start = new Date(Math.ceil((Date.now() + 24 * HOUR) / HOUR) * HOUR);
	const at = (hours: number) => new Date(start.getTime() + hours * HOUR);

	/** A calendar that only this test uses. It is always deleted, and so are its events. */
	async function withCalendar<Result>(body: (calendarId: string) => Promise<Result>) {
		const id = await Calendar.createCalendarAsync({
			title: 'Sveltynx test calendar',
			name: 'sveltynx-test',
			color: '#ff0080',
			ownerAccount: 'sveltynx-test',
			accessLevel: Calendar.CalendarAccessLevel.OWNER,
			source: { name: 'Sveltynx test', isLocalAccount: true, type: Calendar.SourceType.LOCAL }
		});
		try {
			return await body(id);
		} finally {
			await Calendar.deleteCalendarAsync(id);
		}
	}

	const checks = {
		'knows the permission': async () => {
			const permission = await Calendar.getCalendarPermissionsAsync();
			granted = permission.granted;
			note(`permission ${JSON.stringify(permission)}`);
			equal(permission.granted, permission.status === 'granted');
			equal(await Calendar.isAvailableAsync(), true);
		},
		'the permission classes give the same as the functions': async () => {
			const permission = new Calendar.CalendarPermission();
			equal(permission.current, null);
			const stop = $effect.root(() => {
				$effect(() => {
					void permission.current;
				});
			});
			try {
				await waitFor('the permission', () => permission.current);
				const answer = await Calendar.getCalendarPermissionsAsync();
				equal(permission.current, answer);
				equal(permission.granted, answer.granted);
				equal(await permission.refresh(), answer);
				// Android has no reminders, so theirs gets no answer.
				const reminders = new Calendar.RemindersPermission();
				const stopReminders = $effect.root(() => {
					$effect(() => {
						void reminders.current;
					});
				});
				await later(300);
				stopReminders();
				if (isAndroid) equal(reminders.current, null);
			} finally {
				stop();
			}
		},
		'does nothing without the permission': async () => {
			if (granted) return;
			await fails(() => Calendar.getCalendarsAsync(), /CALENDAR permission is required/);
			await fails(() => Calendar.createCalendarAsync({ title: 'x' }), /CALENDAR permission is required/);
		},
		'has what Android has': async () => {
			if (!isAndroid) return;
			for (const body of [
				() => Calendar.getDefaultCalendarAsync(),
				() => Calendar.getSourcesAsync(),
				() => Calendar.getSourceAsync('1'),
				() => Calendar.getRemindersAsync(['1'], null, null, null),
				() => Calendar.getReminderAsync('1'),
				() => Calendar.createReminderAsync(null, {}),
				() => Calendar.getRemindersPermissionsAsync(),
				() => Calendar.requestRemindersPermissionsAsync()
			]) {
				await fails(body, /is not available on android/);
			}
			await fails(() => Calendar.getEventsAsync([], new Date(), new Date()), /non-empty array/);
		},
		'lists the calendars': async () => {
			if (!granted) return;
			const calendars = await Calendar.getCalendarsAsync();
			note(`${calendars.length} calendars, the first ${JSON.stringify(calendars[0])}`);
			equal(Array.isArray(calendars), true);
			for (const calendar of calendars) {
				equal(typeof calendar.id, 'string');
				equal(/^#[0-9A-F]{6}$/.test(calendar.color), true);
				equal(typeof calendar.allowsModifications, 'boolean');
			}
			await fails(() => Calendar.getCalendarsAsync(Calendar.EntityTypes.REMINDER), /not supported on Android/);
		},
		'makes, changes and deletes a calendar': async () => {
			if (!granted) return;
			const id = await Calendar.createCalendarAsync({
				title: 'Sveltynx test calendar',
				name: 'sveltynx-test',
				color: '#ff0080',
				ownerAccount: 'sveltynx-test',
				accessLevel: Calendar.CalendarAccessLevel.OWNER,
				source: { name: 'Sveltynx test', isLocalAccount: true, type: Calendar.SourceType.LOCAL }
			});
			try {
				const found = (await Calendar.getCalendarsAsync()).find((calendar) => calendar.id === id);
				equal(found?.title, 'Sveltynx test calendar');
				equal(found?.name, 'sveltynx-test');
				equal(found?.color, '#FF0080');
				equal(found?.source.isLocalAccount, true);
				equal(found?.accessLevel, 'owner');
				equal(found?.allowsModifications, true);
				// Without it Android loses events of the calendar when it lists more dates.
				equal(found?.isSynced, true);
				await Calendar.updateCalendarAsync(id, { title: 'Renamed', isVisible: false });
				const changed = (await Calendar.getCalendarsAsync()).find((calendar) => calendar.id === id);
				equal(changed?.title, 'Renamed');
				equal(changed?.isVisible, false);
			} finally {
				await Calendar.deleteCalendarAsync(id);
			}
			equal((await Calendar.getCalendarsAsync()).some((calendar) => calendar.id === id), false);
			await fails(() => Calendar.createCalendarAsync({ title: 'x', name: 'y' }), /`source` object|is missing/);
		},
		'makes, reads, changes and deletes an event': async () => {
			if (!granted) return;
			await withCalendar(async (calendarId) => {
				const id = await Calendar.createEventAsync(calendarId, {
					title: 'Sveltynx test event',
					notes: 'Some notes',
					location: 'Girona',
					startDate: at(0),
					endDate: at(1),
					allDay: false,
					availability: Calendar.Availability.FREE,
					alarms: [{ relativeOffset: -30, method: Calendar.AlarmMethod.ALERT }]
				});
				const event = await Calendar.getEventAsync(id);
				note(`event ${JSON.stringify(event)}`);
				equal(event.title, 'Sveltynx test event');
				equal(event.notes, 'Some notes');
				equal(event.location, 'Girona');
				equal(event.calendarId, calendarId);
				equal(new Date(event.startDate).getTime(), at(0).getTime());
				equal(new Date(event.endDate).getTime(), at(1).getTime());
				equal(event.allDay, false);
				equal(event.availability, 'free');
				equal(event.alarms, [{ relativeOffset: -30, method: 'alert' }]);
				equal(event.recurrenceRule, null);

				// It is found in the dates that have it, and only there.
				const inside = await Calendar.getEventsAsync([calendarId], at(-1), at(2));
				equal(inside.map((item) => item.title), ['Sveltynx test event']);
				equal((await Calendar.getEventsAsync([calendarId], at(5), at(8))).length, 0);

				// A change of the title leaves the alarm, a change of the alarm replaces it.
				await Calendar.updateEventAsync(id, { title: 'Changed', allDay: true });
				const changed = await Calendar.getEventAsync(id);
				equal(changed.title, 'Changed');
				equal(changed.allDay, true);
				equal(changed.alarms, [{ relativeOffset: -30, method: 'alert' }]);
				await Calendar.updateEventAsync(id, { alarms: [{ relativeOffset: -5, method: Calendar.AlarmMethod.DEFAULT }] });
				equal((await Calendar.getEventAsync(id)).alarms, [{ relativeOffset: -5, method: 'default' }]);

				await Calendar.deleteEventAsync(id);
				await fails(() => Calendar.getEventAsync(id), /could not be found/);
				await fails(() => Calendar.createEventAsync(calendarId, { title: 'no dates' }), /startDate/);
				await fails(() => Calendar.createEventAsync('999999', { startDate: at(0), endDate: at(1) }), /999999/);
			});
		},
		'repeats an event': async () => {
			if (!granted) return;
			await withCalendar(async (calendarId) => {
				const until = new Date(start.getTime() + 20 * 24 * HOUR);
				const counted = await Calendar.createEventAsync(calendarId, {
					title: 'Every day, 3 times',
					startDate: at(0),
					endDate: at(1),
					recurrenceRule: { frequency: Calendar.Frequency.DAILY, occurrence: 3 }
				});
				const weekly = await Calendar.createEventAsync(calendarId, {
					title: 'Every 2 weeks',
					startDate: at(2),
					endDate: at(3),
					recurrenceRule: { frequency: Calendar.Frequency.WEEKLY, interval: 2, endDate: until }
				});
				equal((await Calendar.getEventAsync(counted)).recurrenceRule, {
					frequency: 'daily',
					interval: null,
					occurrence: 3,
					endDate: null
				});
				const rule = (await Calendar.getEventAsync(weekly)).recurrenceRule;
				equal([rule?.frequency, rule?.interval, rule?.occurrence], ['weekly', 2, null]);
				equal(new Date(rule?.endDate as string).getTime(), Math.floor(until.getTime() / 1000) * 1000);

				const found = await Calendar.getEventsAsync([calendarId], at(-1), new Date(start.getTime() + 4 * 24 * HOUR));
				equal(found.filter((event) => event.title === 'Every day, 3 times').length, 3);

				// One time of the three is cancelled, the other two stay.
				const second = new Date(at(0).getTime() + 24 * HOUR);
				await Calendar.deleteEventAsync(counted, { instanceStartDate: second });
				const left = await Calendar.getEventsAsync([calendarId], at(-1), new Date(start.getTime() + 4 * 24 * HOUR));
				equal(left.filter((event) => event.title === 'Every day, 3 times').length, 2);
				await Calendar.deleteEventAsync(counted);
				await Calendar.deleteEventAsync(weekly);
			});
		},
		'keeps the attendees': async () => {
			if (!granted) return;
			await withCalendar(async (calendarId) => {
				const eventId = await Calendar.createEventAsync(calendarId, { title: 'With people', startDate: at(0), endDate: at(1) });
				equal(await Calendar.getAttendeesForEventAsync(eventId), []);
				const id = await Calendar.createAttendeeAsync(eventId, {
					name: 'Ada',
					email: 'ada@example.com',
					role: Calendar.AttendeeRole.ATTENDEE,
					type: Calendar.AttendeeType.REQUIRED,
					status: Calendar.AttendeeStatus.INVITED
				});
				const [ada] = await Calendar.getAttendeesForEventAsync(eventId);
				note(`attendee ${JSON.stringify(ada)}`);
				equal([ada.name, ada.email, ada.role, ada.type, ada.status], ['Ada', 'ada@example.com', 'attendee', 'required', 'invited']);
				await Calendar.updateAttendeeAsync(id, { status: Calendar.AttendeeStatus.ACCEPTED, type: Calendar.AttendeeType.OPTIONAL });
				const [changed] = await Calendar.getAttendeesForEventAsync(eventId);
				equal([changed.name, changed.status, changed.type], ['Ada', 'accepted', 'optional']);
				// An attendee without a name does not break the list.
				await Calendar.createAttendeeAsync(eventId, {
					email: 'nobody@example.com',
					role: Calendar.AttendeeRole.NONE,
					type: Calendar.AttendeeType.NONE,
					status: Calendar.AttendeeStatus.NONE
				});
				equal((await Calendar.getAttendeesForEventAsync(eventId)).length, 2);
				await Calendar.deleteAttendeeAsync(id);
				equal((await Calendar.getAttendeesForEventAsync(eventId)).length, 1);
				await fails(() => Calendar.createAttendeeAsync(eventId, { email: 'x@example.com' }), /requires a role/);
				await fails(() => Calendar.deleteAttendeeAsync('999999'), /could not be deleted/);
				await Calendar.deleteEventAsync(eventId);
			});
		}
	};

	const iosChecks = {
		'has calendar and reminders permissions': async () => {
			equal((await Calendar.getCalendarPermissionsAsync()).granted, true);
			equal((await Calendar.getRemindersPermissionsAsync()).granted, true);
		},
		'finds the default event calendar and its source': async () => {
			const calendar = await Calendar.getDefaultCalendarAsync();
			equal(calendar.entityType, Calendar.EntityTypes.EVENT);
			const id = calendar.source.id!;
			const source = await Calendar.getSourceAsync(id);
			equal(source.id, id);
			equal((await Calendar.getSourcesAsync()).some((item) => item.id === id), true);
		},
		'creates, updates, queries and deletes its own event': async () => {
			await withCalendar(async (calendarId) => {
				const id = await Calendar.createEventAsync(calendarId, {
					title: 'Sveltynx event check', startDate: at(0), endDate: at(1),
					alarms: [{ relativeOffset: -30 }]
				});
				try {
					await Calendar.updateEventAsync(id, { title: 'Sveltynx updated event' });
					const event = await Calendar.getEventAsync(id);
					equal(event.title, 'Sveltynx updated event');
					equal(event.alarms[0]?.relativeOffset, -30);
					equal((await Calendar.getEventsAsync([calendarId], at(-1), at(2))).map((item) => item.id), [id]);
					equal(await Calendar.getAttendeesForEventAsync(id), []);
				} finally {
					await Calendar.deleteEventAsync(id);
				}
				equal(await Calendar.getEventsAsync([calendarId], at(-1), at(2)), []);
			});
		},
		'creates, updates, queries and deletes its own reminder': async () => {
			const id = await Calendar.createCalendarAsync({
				title: 'Sveltynx reminder check', entityType: Calendar.EntityTypes.REMINDER,
				source: { name: 'Local', type: Calendar.SourceType.LOCAL, isLocalAccount: true }
			});
			try {
				const reminder = await Calendar.createReminderAsync(id, { title: 'Sveltynx reminder', dueDate: at(1) });
				try {
					equal((await Calendar.getReminderAsync(reminder)).title, 'Sveltynx reminder');
					equal((await Calendar.getRemindersAsync([id], null, null, null)).map((item) => item.id), [reminder]);
					await Calendar.updateReminderAsync(reminder, { completed: true });
					equal((await Calendar.getReminderAsync(reminder)).completed, true);
				} finally {
					await Calendar.deleteReminderAsync(reminder);
				}
				equal(await Calendar.getRemindersAsync([id], null, null, null), []);
			} finally {
				await Calendar.deleteCalendarAsync(id);
			}
		}
	};

	async function ask() {
		try {
			const response = await Calendar.requestCalendarPermissionsAsync();
			note(`asked: ${JSON.stringify(response)}`);
		} catch (error) {
			note(`asking failed: ${error}`);
		}
	}

	async function create() {
		try {
			note(
				`create dialog: ${JSON.stringify(
					await Calendar.createEventInCalendarAsync({
						title: 'Written by Sveltynx',
						location: 'Girona',
						notes: 'Save it, or not.',
						startDate: at(0),
						endDate: at(1)
					})
				)}`
			);
		} catch (error) {
			note(`create dialog failed: ${error}`);
		}
	}

	async function open() {
		try {
			await withCalendar(async (calendarId) => {
				const id = await Calendar.createEventAsync(calendarId, { title: 'Open me', startDate: at(0), endDate: at(1) });
				note(`open dialog: ${JSON.stringify(await Calendar.openEventInCalendarAsync({ id }, { startNewActivityTask: false }))}`);
			});
		} catch (error) {
			note(`open dialog failed: ${error}`);
		}
	}
</script>

<Checks title="calendar" checks={isAndroid ? checks : iosChecks}>
	<Text>{said}</Text>
	<Button ontap={ask}>Ask for the permission</Button>
	<Button ontap={create}>Open the screen of a new event</Button>
	<Button ontap={open}>Open an event of a test calendar</Button>
</Checks>
