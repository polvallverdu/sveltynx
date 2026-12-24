<script lang="ts">
	import * as Notifications from '@sveltynx/notifications';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { Button, Text } from '@sveltynx/kit/components';
	import { equal, fails, waitFor } from '#lib/checks.ts';

	const Trigger = Notifications.SchedulableTriggerInputTypes;
	const isIos = device.platform === 'ios';
	let granted = false;
	let said = $state('');
	const note = (text: string) => {
		said = text;
		console.info(`CHECK NOTE ${text}`);
	};
	const later = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));
	const data = { url: '/notifications/opened', deep: [1, null, { café: '🔑' }] };

	const presented = async () =>
		(await Notifications.getPresentedNotificationsAsync()).map(({ request }) => request.identifier);
	/** Waits for it, as Android shows a notification a moment after it is asked to. */
	async function shows(identifier: string, wanted = true) {
		for (let tries = 0; tries < 20; tries++) {
			if ((await presented()).includes(identifier) === wanted) return;
			await later(100);
		}
		throw new Error(`${identifier} ${wanted ? 'does not show' : 'still shows'}`);
	}
	const show = (identifier: string, content: Notifications.NotificationContentInput = {}) =>
		Notifications.scheduleNotificationAsync({
			identifier,
			content: { title: identifier, body: 'Hello', data, ...content },
			trigger: null
		});
	const everything: Notifications.NotificationHandler = {
		handleNotification: async () => ({
			shouldShowBanner: true,
			shouldShowList: true,
			shouldPlaySound: true,
			shouldSetBadge: true
		})
	};

	async function ask() {
		const { status, canAskAgain } = await Notifications.requestPermissionsAsync();
		note(`asked: ${status} ${canAskAgain}`);
	}
	async function newToken() {
		const changes = Notifications.addPushTokenListener(({ type, data }) => console.info(`CHECK NOTE listener ${type} ${data}`));
		await Notifications.unregisterForNotificationsAsync();
		note(`new token ${JSON.stringify(await Notifications.getDevicePushTokenAsync())}`);
		setTimeout(() => changes.remove(), 2000);
	}
	async function soon(seconds: number, identifier: string) {
		await Notifications.scheduleNotificationAsync({
			identifier,
			content: { title: `Title of ${identifier}`, body: 'Tap me', data, categoryIdentifier: 'answers' },
			trigger: { type: Trigger.TIME_INTERVAL, seconds }
		});
		note(`scheduled ${identifier}`);
	}
	/** One with each trigger that has a time, all for the start of the next minute. */
	async function everyKind() {
		const at = new Date(Date.now() + 60_000);
		at.setSeconds(0, 0);
		const time = { hour: at.getHours(), minute: at.getMinutes() };
		const [day, month] = [at.getDate(), at.getMonth()];
		const triggers: Notifications.SchedulableNotificationTriggerInput[] = [
			{ type: Trigger.TIME_INTERVAL, seconds: 60, repeats: true },
			{ type: Trigger.DATE, date: at },
			{ type: Trigger.DAILY, ...time },
			{ type: Trigger.WEEKLY, weekday: at.getDay() + 1, ...time },
			{ type: Trigger.MONTHLY, day, ...time },
			{ type: Trigger.YEARLY, month, day, ...time }
		];
		if (isIos) triggers.push({ type: Trigger.CALENDAR, ...time, second: 5 });
		const wanted = new Set(triggers.map(({ type }) => `kind ${type}`));
		const listening = Notifications.addNotificationReceivedListener(({ request }) => {
			if (!wanted.delete(request.identifier)) return;
			note(`came: ${request.identifier}, ${wanted.size} to come`);
			if (wanted.size) return;
			listening.remove();
			Notifications.cancelAllScheduledNotificationsAsync();
		});
		for (const trigger of triggers) {
			await Notifications.scheduleNotificationAsync({
				identifier: `kind ${trigger.type}`,
				content: { title: trigger.type },
				trigger
			});
		}
		note(`${triggers.length} for ${at}`);
	}

	const checks = {
		'the last tap as a class': async () => {
			const last = new Notifications.LastNotificationResponse();
			equal(last.current, undefined);
			const stop = $effect.root(() => {
				$effect(() => {
					void last.current;
				});
			});
			try {
				await waitFor('the last tap', () => last.current !== undefined);
				equal(last.current, Notifications.getLastNotificationResponse());
				Notifications.clearLastNotificationResponse();
				equal(last.current, null);
			} finally {
				stop();
			}
		},
		'the permission classes give the same as the functions': async () => {
			const permission0 = new Notifications.NotificationsPermission();
			equal(permission0.current, null);
			const permission1 = new Notifications.ExactAlarmPermission();
			equal(permission1.current, null);
			const stop = $effect.root(() => {
				$effect(() => {
					void permission0.current;
					void permission1.current;
				});
			});
			try {
				await waitFor('the permission 0', () => permission0.current);
				const answer0 = await Notifications.getPermissionsAsync();
				equal(permission0.current, answer0);
				equal(permission0.granted, answer0.granted);
				await waitFor('the permission 1', () => permission1.current);
				const answer1 = await Notifications.getExactAlarmPermissionsAsync();
				equal(permission1.current, answer1);
				equal(permission1.granted, answer1.granted);
			} finally {
				stop();
			}
		},
		'knows the permission': async () => {
			const permission = await Notifications.getPermissionsAsync();
			granted = permission.granted;
			equal(permission.granted, permission.status === 'granted');
			note(`permission ${JSON.stringify(permission)}`);
			note(`exact ${JSON.stringify(await Notifications.getExactAlarmPermissionsAsync())}`);
			await Notifications.cancelAllScheduledNotificationsAsync();
			await Notifications.dismissAllNotificationsAsync();
		},
		'shows one now, with all its data': async () => {
			let heard: Notifications.Notification | undefined;
			const listening = Notifications.addNotificationReceivedListener((event) => (heard = event));
			equal(await show('now', { subtitle: 'Sub', color: '#ff0000', badge: 3 }), 'now');
			await later(300);
			listening.remove();
			equal(heard?.request.content.data, data);
			equal(heard?.request.content.title, 'now');
			equal(heard?.request.trigger, null);
			if (!granted) return;
			await shows('now');
			const [shown] = await Notifications.getPresentedNotificationsAsync();
			equal(shown?.request.content.data, data);
			equal(shown?.request.content.subtitle, 'Sub');
			equal(Math.abs(Date.now() - (shown?.date ?? 0)) < 5000, true);
		},
		'dismisses one, and all': async () => {
			if (!granted) return;
			await show('other');
			await shows('other');
			await Notifications.dismissNotificationAsync('now');
			await shows('now', false);
			await shows('other');
			await Notifications.dismissAllNotificationsAsync();
			await shows('other', false);
		},
		'asks the handler': async () => {
			const told: string[] = [];
			Notifications.setNotificationHandler({
				handleNotification: async ({ request }) => {
					told.push(request.identifier);
					const shouldShow = request.identifier !== 'hidden';
					return {
						shouldShowBanner: shouldShow,
						shouldShowList: shouldShow,
						shouldPlaySound: false,
						shouldSetBadge: false
					};
				},
				handleSuccess: (id) => told.push(`done ${id}`)
			});
			await show('hidden');
			await show('seen');
			await later(1000);
			equal(told, ['hidden', 'seen', 'done hidden', 'done seen'].sort((a, b) => told.indexOf(a) - told.indexOf(b)));
			if (granted) await shows('seen');
			equal((await presented()).includes('hidden'), false);
		},
		'hides all without a handler': async () => {
			Notifications.setNotificationHandler(null);
			await show('nobody');
			await later(3500);
			equal((await presented()).includes('nobody'), false);
		},
		'shows it if the handler is late or fails': async () => {
			const errors: string[] = [];
			Notifications.setNotificationHandler({
				handleNotification: ({ request }) =>
					request.identifier === 'late' ? new Promise(() => {}) : Promise.reject(new Error('no')),
				handleError: (id, error) => errors.push(`${id} ${error instanceof Notifications.NotificationTimeoutError}`)
			});
			await show('late');
			await later(3500);
			equal(errors, ['late true']);
			if (granted) await shows('late');
			Notifications.setNotificationHandler(everything);
			await Notifications.dismissAllNotificationsAsync();
		},
		'keeps those for later': async () => {
			// iOS forgets them if the user did not say yes.
			if (isIos && !granted) return;
			const own = await Notifications.scheduleNotificationAsync({
				content: { title: 'Later', data },
				trigger: { type: Trigger.DATE, date: new Date(Date.now() + 3_600_000) }
			});
			await Notifications.scheduleNotificationAsync({
				identifier: 'daily',
				content: { title: 'Daily', sound: false },
				trigger: { type: Trigger.DAILY, hour: 9, minute: 30 }
			});
			const all = await Notifications.getAllScheduledNotificationsAsync();
			equal(all.map(({ identifier }) => identifier).sort(), [own, 'daily'].sort());
			const one = all.find(({ identifier }) => identifier === own);
			equal(one?.content.data, data);
			equal(all.find(({ identifier }) => identifier === 'daily')?.content.sound, null);
			await Notifications.cancelScheduledNotificationAsync(own);
			equal((await Notifications.getAllScheduledNotificationsAsync()).length, 1);
			await Notifications.cancelAllScheduledNotificationsAsync();
			equal(await Notifications.getAllScheduledNotificationsAsync(), []);
		},
		'finds the next date': async () => {
			const next = async (trigger: Notifications.SchedulableNotificationTriggerInput) =>
				new Date((await Notifications.getNextTriggerDateAsync(trigger)) ?? 0);
			const daily = await next({ type: Trigger.DAILY, hour: 9, minute: 30 });
			equal([daily.getHours(), daily.getMinutes(), daily.getSeconds()], [9, 30, 0]);
			equal(daily.getTime() > Date.now() && daily.getTime() <= Date.now() + 25 * 3_600_000, true);
			const weekly = await next({ type: Trigger.WEEKLY, weekday: 1, hour: 8, minute: 0 });
			equal([weekly.getDay(), weekly.getHours()], [0, 8]);
			const monthly = await next({ type: Trigger.MONTHLY, day: 31, hour: 0, minute: 0 });
			equal(monthly.getDate(), 31);
			const yearly = await next({ type: Trigger.YEARLY, month: 1, day: 29, hour: 12, minute: 0 });
			// iOS takes the day after in a year without it.
			const isLeap = yearly.getFullYear() % 4 === 0;
			equal([yearly.getMonth(), yearly.getDate()], isIos && !isLeap ? [2, 1] : [1, 29]);
			equal(await Notifications.getNextTriggerDateAsync({ type: Trigger.DATE, date: 1000 }), null);
		},
		'refuses wrong triggers': async () => {
			const schedule = (trigger: unknown) => () =>
				Notifications.scheduleNotificationAsync({ content: { title: 'x' }, trigger: trigger as null });
			await fails(schedule(undefined), /undefined/);
			await fails(schedule({}), /invalid/);
			await fails(schedule({ type: 'daily', hour: 24, minute: 0 }), /between 0 and 23/);
			await fails(schedule({ type: 'daily', hour: 2 }), /minute parameter needs/);
			await fails(schedule({ type: 'yearly', month: 1, day: 30, hour: 1, minute: 1 }), /between 1 and 29/);
			await fails(schedule({ type: 'timeInterval', seconds: 'x' }), /should be a number/);
			if (isIos) {
				await fails(schedule({ type: 'timeInterval', seconds: 5, repeats: true }), /every 60 seconds/);
				await fails(schedule({ type: 'calendar', hour: 1, timezone: 'Nowhere' }), /no time zone/);
				return;
			}
			await fails(schedule({ type: 'calendar', day: 1 }), /not supported on Android/);
			await fails(
				() => Notifications.scheduleNotificationAsync({ content: { title: 'x', color: 'nice' }, trigger: null }),
				/not a color/
			);
			equal(await Notifications.getAllScheduledNotificationsAsync(), []);
		},
		'takes the parts of a calendar': async () => {
			if (!isIos) return;
			const trigger = { type: Trigger.CALENDAR, weekday: 2, hour: 7, minute: 5, second: 9, repeats: true } as const;
			const next = new Date((await Notifications.getNextTriggerDateAsync(trigger)) ?? 0);
			equal([next.getDay(), next.getHours(), next.getMinutes(), next.getSeconds()], [1, 7, 5, 9]);
			if (!granted) return;
			await Notifications.scheduleNotificationAsync({ identifier: 'calendar', content: { title: 'x' }, trigger });
			const [kept] = await Notifications.getAllScheduledNotificationsAsync();
			note(`calendar ${JSON.stringify(kept?.trigger)}`);
			equal(kept?.trigger && 'dateComponents' in kept.trigger && kept.trigger.dateComponents.weekday, 2);
			await Notifications.cancelAllScheduledNotificationsAsync();
		},
		'has channels': async () => {
			const made = await Notifications.setNotificationChannelAsync('news', {
				name: 'News',
				importance: Notifications.AndroidImportance.HIGH,
				description: 'What is new',
				lightColor: '#ff00ff00',
				vibrationPattern: [0, 100, 50, 100],
				sound: null,
				lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE
			});
			if (isIos) {
				equal([made, await Notifications.getNotificationChannelsAsync()], [null, []]);
				return;
			}
			equal(
				[made?.id, made?.name, made?.importance, made?.description, made?.lightColor, made?.sound],
				['news', 'News', 6, 'What is new', '#FF00FF00', null]
			);
			equal(made?.vibrationPattern, [0, 100, 50, 100]);
			// Android keeps this for the user, and says that it is not set.
			equal(made?.lockscreenVisibility, Notifications.AndroidNotificationVisibility.UNKNOWN);
			equal(await Notifications.getNotificationChannelAsync('news'), made);
			await Notifications.scheduleNotificationAsync({
				identifier: 'in news',
				content: { title: 'In a channel' },
				trigger: { channelId: 'news' }
			});
			if (granted) await shows('in news');
			await Notifications.deleteNotificationChannelAsync('news');
			equal(await Notifications.getNotificationChannelAsync('news'), null);
		},
		'has buttons': async () => {
			const empty = () => Notifications.setNotificationCategoryAsync('empty', []);
			if (isIos) {
				equal((await empty()).actions, []);
				equal(await Notifications.deleteNotificationCategoryAsync('empty'), true);
			} else await fails(empty, /needs an action/);
			const category = await Notifications.setNotificationCategoryAsync('answers', [
				{ identifier: 'open', buttonTitle: 'Open' },
				{ identifier: 'quiet', buttonTitle: 'Quiet', options: { opensAppToForeground: false } },
				{
					identifier: 'reply',
					buttonTitle: 'Reply',
					textInput: { submitButtonTitle: 'Send', placeholder: 'Your answer' },
					options: { opensAppToForeground: false }
				}
			]);
			equal(category.actions.length, 3);
			equal((await Notifications.getNotificationCategoriesAsync()).map(({ identifier }) => identifier), ['answers']);
			equal(await Notifications.deleteNotificationCategoryAsync('none'), false);
		},
		'has a badge': async () => {
			if (!isIos) return;
			equal(await Notifications.setBadgeCountAsync(4), granted);
			if (!granted) return;
			equal(await Notifications.getBadgeCountAsync(), 4);
			equal(await Notifications.setBadgeCountAsync(0), true);
			equal(await Notifications.getBadgeCountAsync(), 0);
		},
		'has a token, or says what is missing': async () => {
			await fails(() => Notifications.getExpoPushTokenAsync(), /Expo's push service/);
			try {
				note(`token ${JSON.stringify(await Notifications.getDevicePushTokenAsync())}`);
			} catch (error) {
				note(`no token: ${error}`);
				equal(/aps-environment|googleServicesFile/.test(String(error)), true);
			}
		},
		'has no badge of its own on Android': async () => {
			if (isIos) return;
			equal(await Notifications.setBadgeCountAsync(4), false);
			equal(await Notifications.setBadgeCountAsync(0), true);
			equal(await Notifications.getBadgeCountAsync(), 0);
			await fails(() => Notifications.requestExactAlarmPermissionsAsync(), /SCHEDULE_EXACT_ALARM/);
		},
		'groups them': async () => {
			if (!granted) return;
			await show('first', { threadIdentifier: 'chat' });
			await show('second', { threadIdentifier: 'chat' });
			await shows('second');
			await later(300);
			equal((await presented()).sort(), ['first', 'second']);
			await Notifications.dismissAllNotificationsAsync();
		}
	};
</script>

<Checks title="notifications" {checks}>
	<Button ontap={ask}>Ask for the permission</Button>
	<Button ontap={() => soon(20, 'soon')}>In 20 seconds</Button>
	<Button variant="outline" ontap={() => soon(3600, 'hour')}>In an hour</Button>
	<Button variant="outline" ontap={newToken}>A new push token</Button>
	<Button variant="outline" ontap={everyKind}>With every trigger</Button>
	<Text class="text-foreground">{said}</Text>
</Checks>
