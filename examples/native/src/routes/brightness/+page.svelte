<script lang="ts">
	import * as Device from '@sveltynx/device';
	import * as Brightness from '@sveltynx/brightness';
	import Checks from '#lib/Checks.svelte';
	import { Button, Text } from '@sveltynx/kit/components';
	import { device } from 'sveltynx/device';
	import { equal, fails, waitFor } from '#lib/checks.ts';

	let said = $state('');
	let granted = false;
	const note = (text: string) => {
		said = text;
		console.info(`CHECK NOTE ${text}`);
	};
	const near = (found: number, wanted: number) => Math.abs(found - wanted) < 0.01;

	const checks = {
		'the permission class gives the same as the function': async () => {
			const permission = new Brightness.BrightnessPermission();
			equal(permission.current, null);
			const stop = $effect.root(() => {
				$effect(() => {
					void permission.current;
				});
			});
			try {
				await waitFor('the permission', () => permission.current);
				const answer = await Brightness.getPermissionsAsync();
				equal(permission.current, answer);
				equal(permission.granted, answer.granted);
				equal(await permission.refresh(), answer);
			} finally {
				stop();
			}
		},
		'is available': async () => equal(await Brightness.isAvailableAsync(), true),
		'knows the permission': async () => {
			const permission = await Brightness.getPermissionsAsync();
			granted = permission.granted;
			note(`permission ${JSON.stringify(permission)}`);
			equal(permission.granted, permission.status === 'granted');
			equal(permission.expires, 'never');
		},
		'reads the brightness': async () => {
			const brightness = await Brightness.getBrightnessAsync();
			const system = await Brightness.getSystemBrightnessAsync();
			note(`window ${brightness} system ${system}`);
			equal(brightness >= 0 && brightness <= 1 && system >= 0 && system <= 1, true);
			equal(await Brightness.isUsingSystemBrightnessAsync(), device.platform === 'android');
		},
		'sets the brightness of the app': async () => {
			if (device.platform === 'ios' && !Device.isDevice) {
				await fails(() => Brightness.setBrightnessAsync(Number.NaN), /cannot be called with NaN/);
				note('The simulator does not apply brightness changes');
				return;
			}
			const before = await Brightness.getBrightnessAsync();
			try {
				await Brightness.setBrightnessAsync(0.3);
				await waitFor('brightness 0.3', async () => near(await Brightness.getBrightnessAsync(), 0.3));
				equal(await Brightness.isUsingSystemBrightnessAsync(), false);
				await Brightness.setBrightnessAsync(7);
				equal(await Brightness.getBrightnessAsync(), 1);
				await Brightness.setBrightnessAsync(-2);
				equal(await Brightness.getBrightnessAsync(), 0);
				await fails(() => Brightness.setBrightnessAsync(Number.NaN), /cannot be called with NaN/);
				await Brightness.restoreSystemBrightnessAsync();
				equal(await Brightness.isUsingSystemBrightnessAsync(), device.platform === 'android');
			} finally {
				if (device.platform === 'ios') await Brightness.setBrightnessAsync(before);
			}
		},
		'knows the mode': async () => {
			const mode = await Brightness.getSystemBrightnessModeAsync();
			if (device.platform === 'ios') return equal(mode, Brightness.BrightnessMode.UNKNOWN);
			note(`mode ${Brightness.BrightnessMode[mode]}`);
			equal(mode === Brightness.BrightnessMode.AUTOMATIC || mode === Brightness.BrightnessMode.MANUAL, true);
		},
		'asks for the permission to change the phone': async () => {
			if (granted) return;
			await fails(() => Brightness.setSystemBrightnessAsync(0.5), /WRITE_SETTINGS permission/);
			await fails(() => Brightness.setSystemBrightnessModeAsync(Brightness.BrightnessMode.MANUAL), /WRITE_SETTINGS permission/);
			await fails(() => Brightness.setSystemBrightnessAsync(Number.NaN), /cannot be called with NaN/);
		},
		'changes the phone': async () => {
			if (device.platform === 'ios' && !Device.isDevice) return;
			if (!granted) return;
			const mode = await Brightness.getSystemBrightnessModeAsync();
			const before = await Brightness.getSystemBrightnessAsync();
			try {
				await Brightness.setSystemBrightnessAsync(0.5);
				equal(near(await Brightness.getSystemBrightnessAsync(), 0.5), true);
				if (device.platform === 'ios') return;
				equal(await Brightness.getSystemBrightnessModeAsync(), Brightness.BrightnessMode.MANUAL);
				await Brightness.setSystemBrightnessModeAsync(Brightness.BrightnessMode.AUTOMATIC);
				equal(await Brightness.getSystemBrightnessModeAsync(), Brightness.BrightnessMode.AUTOMATIC);
				await Brightness.setSystemBrightnessModeAsync(Brightness.BrightnessMode.UNKNOWN);
				equal(await Brightness.getSystemBrightnessModeAsync(), Brightness.BrightnessMode.AUTOMATIC);
			} finally {
				// What the phone had before.
				await Brightness.setSystemBrightnessAsync(before);
				await Brightness.setSystemBrightnessModeAsync(mode);
			}
		},
		'listens without a sound': () => Brightness.addBrightnessListener(() => {}).remove()
	};
</script>

<Checks title="brightness" {checks}>
	<Button
		variant="outline"
		ontap={() => Brightness.requestPermissionsAsync().then((permission) => note(`asked: ${JSON.stringify(permission)}`))}
	>
		Ask to change the settings
	</Button>
	<Button variant="outline" ontap={() => Brightness.setBrightnessAsync(0.1)}>Dim the app</Button>
	<Button variant="outline" ontap={() => Brightness.restoreSystemBrightnessAsync()}>As the phone</Button>
	<Text class="text-foreground">{said}</Text>
</Checks>
