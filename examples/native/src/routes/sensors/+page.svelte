<script lang="ts">
	import { device } from 'sveltynx/device';
	import * as Sensors from '@sveltynx/sensors';
	import { Button, Text } from '@sveltynx/kit/components';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails, later, waitFor } from '#lib/checks.ts';

	let steps = $state('not asked');

	const named = {
		Accelerometer: Sensors.Accelerometer,
		Gyroscope: Sensors.Gyroscope,
		Magnetometer: Sensors.Magnetometer,
		MagnetometerUncalibrated: Sensors.MagnetometerUncalibrated,
		Barometer: Sensors.Barometer,
		LightSensor: Sensors.LightSensor,
		DeviceMotion: Sensors.DeviceMotion
	};

	/** What a sensor gives in the first seconds. The emulator has all of them, a phone may not. */
	const read = async (
		name: keyof typeof named,
		complete: (measurement: any) => boolean = () => true
	) => {
		const sensor = named[name];
		if (!(await sensor.isAvailableAsync())) {
			console.info(`CHECK NOTE ${name} is not available`);
			return;
		}
		let first: unknown;
		const subscription = sensor.addListener((measurement) => {
			if (!first && complete(measurement)) first = measurement;
		});
		try {
			equal(sensor.hasListeners(), true);
			await waitFor(`a measurement of ${name}`, () => first, 4000);
		} finally {
			subscription.remove();
		}
		console.info(`CHECK NOTE ${name} ${JSON.stringify(first)}`);
		equal(sensor.hasListeners(), false);
		return first as Record<string, unknown>;
	};

	const checks = {
		'the permission class gives the same as the function': async () => {
			const permission = new Sensors.PedometerPermission();
			equal(permission.current, null);
			const stop = $effect.root(() => {
				$effect(() => {
					void permission.current;
				});
			});
			try {
				await waitFor('the permission', () => permission.current);
				const answer = await Sensors.Pedometer.getPermissionsAsync();
				equal(permission.current, answer);
				equal(permission.granted, answer.granted);
			} finally {
				stop();
			}
		},
		'tells which sensors it has': async () => {
			for (const [name, sensor] of Object.entries(named)) {
				const has = await sensor.isAvailableAsync();
				console.info(`CHECK NOTE ${name} ${has}`);
				equal(typeof has, 'boolean');
			}
			equal(await Sensors.Pedometer.isAvailableAsync() !== undefined, true);
		},
		'the accelerometer measures in g': async () => {
			const m = await read('Accelerometer');
			if (!m) return;
			equal(['x', 'y', 'z', 'timestamp'].every((key) => typeof m[key] === 'number'), true);
			// Lying still it measures the gravity: about 1 g.
			const g = Math.hypot(m.x as number, m.y as number, m.z as number);
			console.info(`CHECK NOTE gravity ${g}`);
			equal(g > 0.5 && g < 1.5, true);
		},
		'the gyroscope': async () => {
			const m = await read('Gyroscope');
			if (m) equal(['x', 'y', 'z', 'timestamp'].every((key) => typeof m[key] === 'number'), true);
		},
		'the magnetometers': async () => {
			for (const name of ['Magnetometer', 'MagnetometerUncalibrated'] as const) {
				const m = await read(name);
				if (m) equal(['x', 'y', 'z', 'timestamp'].every((key) => typeof m[key] === 'number'), true);
			}
		},
		'the barometer': async () => {
			const m = await read('Barometer');
			if (m) equal(typeof m.pressure, 'number');
		},
		'the light sensor': async () => {
			const m = await read('LightSensor');
			if (m) equal(typeof m.illuminance, 'number');
		},
		'the device motion': async () => {
			// The first events lack the parts whose sensors have not answered yet, as in Expo.
			const m = (await read('DeviceMotion', (m) => m.accelerationIncludingGravity && m.rotation)) as any;
			if (!m) return;
			equal(Sensors.DeviceMotion.Gravity, 9.80665);
			equal([0, 90, 180, -90].includes(m.orientation), true);
			equal(typeof m.interval, 'number');
			equal(['accelerationIncludingGravity', 'rotation'].every((key) => m[key] && typeof m[key].x !== 'string'), true);
		},
		'a slower sensor gives fewer measurements': async () => {
			if (!(await Sensors.Accelerometer.isAvailableAsync())) return;
			const count = async (interval: number) => {
				Sensors.Accelerometer.setUpdateInterval(interval);
				let n = 0;
				const subscription = Sensors.Accelerometer.addListener(() => n++);
				await later(2000);
				subscription.remove();
				return n;
			};
			const fast = await count(50);
			const slow = await count(500);
			console.info(`CHECK NOTE 50 ms gave ${fast}, 500 ms gave ${slow}`);
			equal(fast > slow * 2, true);
			Sensors.Accelerometer.setUpdateInterval(100);
		},
		'a changed interval reaches a running sensor': async () => {
			if (!(await Sensors.Accelerometer.isAvailableAsync())) return;
			Sensors.Accelerometer.setUpdateInterval(50);
			let n = 0;
			const subscription = Sensors.Accelerometer.addListener(() => n++);
			await later(1000);
			Sensors.Accelerometer.setUpdateInterval(500);
			await later(200);
			n = 0;
			await later(2000);
			subscription.remove();
			console.info(`CHECK NOTE ${n} measurements in 2 s at 500 ms`);
			equal(n >= 2 && n <= 6, true);
			Sensors.Accelerometer.setUpdateInterval(100);
		},
		'removing the listeners stops the sensor': async () => {
			const sensor = Sensors.Accelerometer;
			if (!(await sensor.isAvailableAsync())) return;
			let n = 0;
			const a = sensor.addListener(() => n++);
			const b = sensor.addListener(() => n++);
			equal(sensor.getListenerCount(), 2);
			sensor.removeSubscription(a);
			equal(sensor.getListenerCount(), 1);
			sensor.removeAllListeners();
			equal(sensor.hasListeners(), false);
			b.remove();
			await later(300);
			n = 0;
			await later(700);
			equal(n, 0);
		},
		'the permission of the pedometer': async () => {
			const response = await Sensors.Pedometer.getPermissionsAsync();
			console.info(`CHECK NOTE pedometer permission ${JSON.stringify(response)}`);
			equal(['granted', 'denied', 'undetermined'].includes(response.status), true);
			equal(response.granted, response.status === 'granted');
		},
		'reports device motion permission': async () => {
			const motion = await Sensors.DeviceMotion.getPermissionsAsync();
			if (device.platform === 'ios') equal(motion, await Sensors.Pedometer.getPermissionsAsync());
			else equal(motion.granted, true);
			equal((await Sensors.Accelerometer.requestPermissionsAsync()).granted, true);
		},
		'the steps of a date range': async () => {
			await fails(
				() => Sensors.Pedometer.getStepCountAsync(new Date(), new Date(0)),
				/start date must precede/
			);
			if (device.platform === 'ios') {
				if (!await Sensors.Pedometer.isAvailableAsync() || !(await Sensors.Pedometer.getPermissionsAsync()).granted) {
					console.info('CHECK NOTE step history requires pedometer hardware and motion permission');
					return;
				}
				const end = new Date();
				const { steps } = await Sensors.Pedometer.getStepCountAsync(new Date(end.getTime() - 60_000), end);
				equal(Number.isInteger(steps) && steps >= 0, true);
				return;
			}
			if (device.platform !== 'android') return;
			const recording = await Sensors.Pedometer.isRecordingAvailableAsync();
			const allowed = (await Sensors.Pedometer.getPermissionsAsync()).granted;
			console.info(`CHECK NOTE step history ${JSON.stringify({ recording, allowed })}`);
			const hour = () => Sensors.Pedometer.getStepCountAsync(new Date(Date.now() - 3600_000), new Date());
			if (!recording) {
				// Without Google Play services in the app, or on a phone without them.
				await fails(hour, /pedometerPlayServicesEnabled|not available/);
			} else if (!allowed) {
				await fails(() => Sensors.Pedometer.subscribeRecordingAsync(), /ACTIVITY_RECOGNITION/);
			} else {
				await Sensors.Pedometer.subscribeRecordingAsync();
				try {
					const { steps } = await hour();
					console.info(`CHECK NOTE steps in the last hour: ${steps}`);
					equal(Number.isInteger(steps) && steps >= 0, true);
				} finally {
					await Sensors.Pedometer.unsubscribeRecordingAsync();
				}
			}
		}
	};

	let subscription: Sensors.Subscription | undefined;
	const watch = async () => {
		subscription?.remove();
		const response = await Sensors.Pedometer.requestPermissionsAsync();
		steps = `permission ${response.status}`;
		if (!response.granted) return;
		subscription = Sensors.Pedometer.watchStepCount(({ steps: n }) => {
			steps = `${n} steps`;
			console.info(`CHECK NOTE steps ${n}`);
		});
	};
	$effect(() => () => subscription?.remove());
</script>

<Checks title="sensors" {checks}>
	<Text class="text-muted-foreground">The pedometer needs the permission and a walk: {steps}</Text>
	<Button ontap={watch}>Ask, and count the steps</Button>
</Checks>
