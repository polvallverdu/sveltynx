<script lang="ts">
	import * as BackgroundTask from '@sveltynx/background-task';
	import * as Location from '@sveltynx/location';
	import * as Notifications from '@sveltynx/notifications';
	import * as TaskManager from '@sveltynx/task-manager';
	import { device } from 'sveltynx/device';
	import { nativeModule } from 'sveltynx/module';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails, waitFor } from '#lib/checks.ts';

	const probe = nativeModule('Probe');
	const read = (key: string) => {
		const text = probe.call<string | null>('get', key);
		return text ? (JSON.parse(text) as Record<string, unknown>) : null;
	};
	const isPhone = device.platform !== 'web';
	// Near the Sagrada Família. `adb emu geo fix 2.1744 41.4036` puts the emulator there.
	const home = { identifier: 'home', latitude: 41.4036, longitude: 2.1744, radius: 200 };

	// Before the first task, whose engine has the module of notifications too.
	const received: string[] = [];
	if (isPhone) Notifications.addNotificationReceivedListener(({ request }) => received.push(request.identifier));

	const checks = {
		'is available': async () => equal(await TaskManager.isAvailableAsync(), isPhone),
		'the main thread knows the tasks of src/tasks.ts': () => {
			equal(TaskManager.isTaskDefined('periodic'), true);
			equal(TaskManager.isTaskDefined('nothing'), false);
		},
		'a task that is not defined cannot be registered': () =>
			fails(() => BackgroundTask.registerTaskAsync('nothing'), /not defined/),
		'background tasks are available': async () =>
			equal(await BackgroundTask.getStatusAsync(), isPhone ? BackgroundTask.BackgroundTaskStatus.Available : BackgroundTask.BackgroundTaskStatus.Restricted),
		'registers a periodic task with its options': async () => {
			if (!isPhone) return;
			probe.call('clear');
			// New work runs at once on Android; work left from before keeps its time.
			await TaskManager.unregisterAllTasksAsync();
			await BackgroundTask.registerTaskAsync('periodic', { minimumInterval: 15 });
			equal(await TaskManager.isTaskRegisteredAsync('periodic'), true);
			equal(await TaskManager.getTaskOptionsAsync('periodic'), { minimumInterval: 15 });
			const found = (await TaskManager.getRegisteredTasksAsync()).find((task) => task.taskName === 'periodic');
			equal(found, { taskName: 'periodic', taskType: 'backgroundTask', options: { minimumInterval: 15 } });
		},
		'runs it in an engine of its own, with fetch': async () => {
			if (!isPhone) return;
			// The trigger works in development builds only, as in Expo. Android runs new work at
			// once when the app is open, so a release build runs it too; iOS waits for the system.
			const triggered = await BackgroundTask.triggerTaskWorkerForTestingAsync();
			if (!triggered && device.platform !== 'android') return;
			await waitFor('the task', () => read('periodic'), 30_000);
			const found = read('periodic');
			equal(found?.hasPage, false);
			equal(found?.status, 200);
		},
		'a notification of a task comes to the page': async () => {
			// On iOS only once the user allowed them.
			if (device.platform !== 'android') return;
			// New work runs at once, also in a release build, where the trigger does nothing.
			await TaskManager.unregisterAllTasksAsync();
			await BackgroundTask.registerTaskAsync('notify');
			await BackgroundTask.triggerTaskWorkerForTestingAsync();
			await waitFor('the task', () => read('notify'), 30_000);
			equal(read('notify')?.now, 'ok');
			await waitFor('the notification', () => received.includes('from a task'));
			await BackgroundTask.unregisterTaskAsync('notify');
		},
		'unregisters it': async () => {
			if (!isPhone) return;
			await BackgroundTask.unregisterTaskAsync('periodic');
			equal(await TaskManager.isTaskRegisteredAsync('periodic'), false);
			equal(await TaskManager.getTaskOptionsAsync('periodic'), null);
		},
		'location updates need a defined task name': () =>
			fails(() => Location.startLocationUpdatesAsync(''), /non-empty string/),
		'geofencing needs regions': () => fails(() => Location.startGeofencingAsync('fences', []), /cannot be empty/),
		'starts and stops geofencing': async () => {
			if (!isPhone) return;
			if (!(await Location.getForegroundPermissionsAsync()).granted) throw new Error('grant the location first');
			await Location.startGeofencingAsync('fences', [home]);
			equal(await Location.hasStartedGeofencingAsync('fences'), true);
			equal(await Location.hasStartedLocationUpdatesAsync('fences'), false);
			const { regions } = await TaskManager.getTaskOptionsAsync<{ regions: { identifier: string }[] }>('fences');
			equal(regions[0]?.identifier, 'home');
			await Location.stopGeofencingAsync('fences');
			equal(await Location.hasStartedGeofencingAsync('fences'), false);
		},
		'starts and stops location updates': async () => {
			if (!isPhone) return;
			await Location.startLocationUpdatesAsync('places', { accuracy: Location.Accuracy.High, timeInterval: 1000 });
			equal(await Location.hasStartedLocationUpdatesAsync('places'), true);
			await Location.stopLocationUpdatesAsync('places');
			equal(await Location.hasStartedLocationUpdatesAsync('places'), false);
		},
		'unregisters all': async () => {
			if (!isPhone) return;
			await Location.startGeofencingAsync('fences', [home]);
			await TaskManager.unregisterAllTasksAsync();
			equal(await TaskManager.getRegisteredTasksAsync(), []);
		}
	};
</script>

<Checks title="background" {checks} />
