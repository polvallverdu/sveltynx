<!--
	Starts the tasks that run on after the app is gone, for the tests with the app swiped away, after
	a reboot and in Doze: `adb shell am start -d "sveltynx-background://setup?what=places-service"`.
-->
<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import { page } from '$app/state';
	import * as BackgroundTask from '@sveltynx/background-task';
	import * as Location from '@sveltynx/location';
	import * as Notifications from '@sveltynx/notifications';
	import * as TaskManager from '@sveltynx/task-manager';
	import { nativeModule } from 'sveltynx/module';

	const probe = nativeModule('Probe');
	let status = $state('…');

	const home = { identifier: 'home', latitude: 41.4036, longitude: 2.1744, radius: 200 };
	const steps: Record<string, () => Promise<unknown>> = {
		periodic: () => BackgroundTask.registerTaskAsync('periodic', { minimumInterval: 15 }),
		slow: () => BackgroundTask.registerTaskAsync('slow', { minimumInterval: 15 }),
		notify: () => BackgroundTask.registerTaskAsync('notify', { minimumInterval: 15 }),
		places: () => Location.startLocationUpdatesAsync('places', { accuracy: Location.Accuracy.High, timeInterval: 2000, distanceInterval: 0 }),
		'places-service': () =>
			Location.startLocationUpdatesAsync('places', {
				accuracy: Location.Accuracy.High,
				timeInterval: 2000,
				distanceInterval: 0,
				foregroundService: { notificationTitle: 'Following you', notificationBody: 'For the background checks', notificationColor: '#4630EB' }
			}),
		fences: () => Location.startGeofencingAsync('fences', [home]),
		push: () => Notifications.registerTaskAsync('push'),
		clear: async () => {
			await TaskManager.unregisterAllTasksAsync();
			probe.call('clear');
		}
	};

	async function run(what: string) {
		try {
			await steps[what]?.();
			const tasks = await TaskManager.getRegisteredTasksAsync();
			status = `${what}: ${tasks.map((task) => task.taskName).join(', ') || 'none'}`;
		} catch (error) {
			status = `${what} failed: ${error}`;
		}
		probe.call('log', `SETUP ${status}`);
	}
	$effect(() => {
		void run(page.url.searchParams.get('what') ?? '');
	});
</script>

<View class="page">
	<Text class="title">Setup</Text>
	<Text>{status}</Text>
</View>
