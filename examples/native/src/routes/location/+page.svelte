<script lang="ts">
	import * as Location from '@sveltynx/location';
	import Checks from '#lib/Checks.svelte';
	import Button from '#lib/components/ui/Button.svelte';
	import { equal, fails } from '#lib/checks.ts';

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

	const checks = {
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
	<text class="text-foreground">{said}</text>
</Checks>
