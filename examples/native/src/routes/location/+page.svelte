<script lang="ts">
	import * as Location from '@sveltynx/location';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { Button, Text } from '@sveltynx/kit/components';
	import { equal, fails, waitFor } from '#lib/checks.ts';

	let said = $state('');
	let granted = false;
	const note = (text: string) => {
		said = text;
		console.info(`CHECK NOTE ${text}`);
	};
	const later = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

	async function ask() {
		const { status, canAskAgain, android } = await Location.requestForegroundPermissionsAsync();
		note(`asked: ${status} ${canAskAgain} ${android?.accuracy}`);
	}
	async function watch() {
		const watching = await Location.watchPositionAsync(
			{ accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 0 },
			({ coords }) => note(`watched ${coords.latitude.toFixed(3)} ${coords.longitude.toFixed(3)}`),
			(reason) => note(`watch failed ${reason}`)
		);
		setTimeout(() => {
			watching.remove();
			watching.remove();
			note('watch ended');
		}, 15_000);
	}

	async function motion() {
		const { status } = await Location.requestMotionActivityPermissionsAsync();
		note(`motion permission ${status}`);
		const watching = await Location.watchMotionActivityAsync(
			({ activities }) =>
				note(`doing ${Object.entries(activities).filter(([, { detected }]) => detected).map(([name, { confidence }]) => `${name} ${confidence}`)}`),
			(reason) => note(`motion failed ${reason}`)
		);
		setTimeout(() => {
			watching.remove();
			note('motion watch ended');
		}, 60_000);
	}

	const checks = {
		'reports background permission': async () => {
			if (device.platform === 'android') {
				await fails(() => Location.getBackgroundPermissionsAsync(), /ACCESS_BACKGROUND_LOCATION/);
			} else {
				const background = await Location.getBackgroundPermissionsAsync();
				const foreground = await Location.getForegroundPermissionsAsync();
				equal(background.granted, background.ios?.scope === 'always');
				equal(background.ios?.scope, foreground.ios?.scope);
			}
		},
		'motion activity: the class gives what the function gives': async () => {
			const permission = new Location.MotionActivityPermission();
			const stop = $effect.root(() => {
				$effect(() => {
					void permission.current;
				});
			});
			try {
				await waitFor('the answer', () => permission.current);
				const answer = await Location.getMotionActivityPermissionsAsync();
				console.info(`CHECK NOTE motion ${JSON.stringify(answer)}`);
				equal(permission.current, answer);
				equal(permission.granted, answer.granted);
			} finally {
				stop();
			}
		},
		'motion activity: watches it, or says why not': async () => {
			await fails(() => Location.getMotionActivityAsync({ timeout: 0 }), /positive, finite/);
			const motion = await Location.getMotionActivityPermissionsAsync();
			// iOS would ask for the permission here. The button does that.
			if (device.platform === 'ios' && motion.status === 'undetermined') return;
			try {
				const { activities, timestamp } = await Location.getMotionActivityAsync({ timeout: 15_000 });
				equal(Object.keys(activities).sort(), Object.values(Location.MotionActivityType).sort());
				equal(Math.abs(Date.now() - timestamp) < 24 * 3600_000, true);
				note(`doing ${JSON.stringify(activities)}`);
			} catch (error) {
				note(`motion: ${error}`);
				const why = motion.granted ? /within 15000 ms|not available|needs Google Play/ : /permission|not available|needs Google Play/;
				if (!why.test(String(error))) throw error;
			}
		},
		'the permission class gives the same as the function': async () => {
			const permission0 = new Location.LocationPermission();
			equal(permission0.current, null);
			const stop = $effect.root(() => {
				$effect(() => {
					void permission0.current;
				});
			});
			try {
				await waitFor('the permission 0', () => permission0.current);
				const answer0 = await Location.getForegroundPermissionsAsync();
				equal(permission0.current, answer0);
				equal(permission0.granted, answer0.granted);
			} finally {
				stop();
			}
		},
		'knows the permission': async () => {
			const permission = await Location.getForegroundPermissionsAsync();
			granted = permission.granted;
			equal(permission.granted, permission.status === 'granted');
			equal(permission.expires, 'never');
			note(`permission ${permission.status} ${permission.android?.accuracy}`);
		},
		'knows what is on': async () => {
			const status = await Location.getProviderStatusAsync();
			equal(status.locationServicesEnabled, await Location.hasServicesEnabledAsync());
			note(`status ${JSON.stringify(status)}`);
		},
		'refuses without the permission': async () => {
			if (granted) return;
			await fails(() => Location.getCurrentPositionAsync(), /Not authorized/);
			await fails(() => Location.getLastKnownPositionAsync(), /Not authorized/);
			await fails(() => Location.watchPositionAsync({}, () => {}), /Not authorized/);
		},
		'finds the phone': async () => {
			if (!granted) return;
			const start = Date.now();
			const { coords, timestamp } = await Location.getCurrentPositionAsync({
				accuracy: Location.Accuracy.High
			});
			equal(typeof coords.latitude, 'number');
			equal(Math.abs(Date.now() - timestamp) < 120_000, true);
			note(`current ${coords.latitude.toFixed(3)} ${coords.longitude.toFixed(3)} in ${Date.now() - start} ms`);
		},
		'remembers the last place': async () => {
			if (!granted) return;
			equal(!!(await Location.getLastKnownPositionAsync()), true);
			equal(await Location.getLastKnownPositionAsync({ requiredAccuracy: 0 }), null);
			equal(await Location.getLastKnownPositionAsync({ maxAge: -1 }), null);
		},
		'reads the compass': async () => {
			try {
				const heading = await Location.getHeadingAsync();
				equal(heading.magHeading >= 0 && heading.magHeading <= 360, true);
				note(`heading ${JSON.stringify(heading)}`);
			} catch (error) {
				// The iOS simulator has none.
				if (!/no compass/.test(String(error))) throw error;
				note(`compass: ${error}`);
			}
		},
		'finds an address': async () => {
			try {
				const [place] = await Location.geocodeAsync('Plaça de Catalunya, Barcelona');
				equal(place && Math.round(place.latitude), 41);
				const [address] = await Location.reverseGeocodeAsync(place ?? { latitude: 0, longitude: 0 });
				equal(address?.isoCountryCode, 'ES');
				note(`address ${JSON.stringify(address)}`);
			} catch (error) {
				// An emulator without Google's apps, or without a network, has no geocoder.
				note(`geocoder: ${error}`);
			}
		},
		'refuses what is no place': async () => {
			await fails(() => Location.geocodeAsync(5 as never), /must be a string/);
			await fails(() => Location.reverseGeocodeAsync({} as never), /number properties/);
		},
		'stops to watch': async () => {
			if (!granted) return;
			let found = 0;
			const watching = await Location.watchPositionAsync({ accuracy: 6, distanceInterval: 0 }, () => found++);
			watching.remove();
			const before = found;
			await later(2000);
			equal(found, before);
		}
	};
</script>

<Checks title="location" {checks}>
	<Button ontap={ask}>Ask for the permission</Button>
	<Button variant="outline" ontap={() => watch().catch((error) => note(String(error)))}>Watch</Button>
	<Button variant="outline" ontap={() => motion().catch((error) => note(String(error)))}>What am I doing?</Button>
	<Text class="text-foreground">{said}</Text>
</Checks>
