<script lang="ts">
	import * as Notifications from '@sveltynx/notifications';
	import Checks from '#lib/Checks.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { equal, fails } from '#lib/checks.ts';

	const Trigger = Notifications.SchedulableTriggerInputTypes;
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
	async function soon(seconds: number, identifier: string) {
		await Notifications.scheduleNotificationAsync({
			identifier,
			content: { title: `Title of ${identifier}`, body: 'Tap me', data, categoryIdentifier: 'answers' },
			trigger: { type: Trigger.TIME_INTERVAL, seconds }
		});
		note(`scheduled ${identifier}`);
	}

	const checks = {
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
			equal([yearly.getMonth(), yearly.getDate(), yearly.getFullYear() % 4], [1, 29, 0]);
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
			await fails(schedule({ type: 'calendar', day: 1 }), /not supported on Android/);
			await fails(
				() => Notifications.scheduleNotificationAsync({ content: { title: 'x', color: 'nice' }, trigger: null }),
				/not a color/
			);
			equal(await Notifications.getAllScheduledNotificationsAsync(), []);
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
			await fails(() => Notifications.setNotificationCategoryAsync('empty', []), /needs an action/);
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
		'has no badge of its own, and no push': async () => {
			equal(await Notifications.setBadgeCountAsync(4), false);
			equal(await Notifications.setBadgeCountAsync(0), true);
			equal(await Notifications.getBadgeCountAsync(), 0);
			await fails(() => Notifications.getDevicePushTokenAsync(), /Firebase/);
			await fails(() => Notifications.getExpoPushTokenAsync(), /Expo's push service/);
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
	<text class="text-foreground">{said}</text>
</Checks>
