<script lang="ts">
	import * as DevClient from '@sveltynx/dev-client';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { Button, Text } from '@sveltynx/kit/components';
	import { equal, fails, later } from '#lib/checks.ts';

	let said = $state(0);
	const isPhone = device.platform !== 'web';
	// Rspeedy and Vite both say whether the bundle is a development one.
	const dev = import.meta.env.DEV;

	const checks = {
		'is a development build when "sveltynx dev" serves the bundle': () => {
			const found = DevClient.isDevelopmentBuild();
			console.info(`CHECK NOTE development build ${found}, bundle from sveltynx dev ${dev}`);
			if (!isPhone) return equal(found, false);
			// A release build has no development app. A debug one may show the bundle inside it.
			if (dev) equal(found, true);
		},
		'adds its own items to the menu': async () => {
			if (!isPhone) {
				return fails(() => DevClient.registerDevMenuItems([]), /development build/);
			}
			await DevClient.registerDevMenuItems([
				{ name: 'Say hello', callback: () => (said += 1), shouldCollapse: true }
			]);
		},
		'opens and closes the menu': async () => {
			if (!isPhone) return fails(async () => DevClient.openMenu(), /development build/);
			DevClient.openMenu();
			await later(800);
			console.info('CHECK NOTE menu open');
			DevClient.closeMenu();
			await later(300);
			DevClient.hideMenu();
		}
	};
</script>

<Checks title="dev-client" {checks}>
	<Text>The menu: shake the phone, press with three fingers, or "adb shell input keyevent 82".</Text>
	<Text>Its "Say hello" was tapped {said} times</Text>
	<Button variant="outline" ontap={() => DevClient.openMenu()}>Open the menu</Button>
</Checks>
