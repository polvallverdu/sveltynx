<script lang="ts">
	import * as Device from '@sveltynx/device';
	import { device, onActiveChange, openSettings } from 'sveltynx/device';
	import { Button, Text } from '@sveltynx/kit/components';
	import { onMount } from 'svelte';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails } from '#lib/checks.ts';

	const note = (value: unknown) => console.info(`CHECK NOTE ${JSON.stringify(value)}`);
	let answers = $state('');
	/** Each call has its own answer, also when it asks again before the user is back. */
	async function ask(name: string) {
		const opened = await openSettings();
		answers += ` ${name}: ${opened}`;
	}

	/** For the log: go home and back, open a question for a permission, lock the phone. */
	let changes = $state('');
	onMount(() =>
		onActiveChange((isActive) => {
			changes += ` ${isActive}`;
			console.info(`CHECK NOTE active ${isActive}`);
		})
	);
	$effect(() => console.info(`CHECK NOTE device.isActive ${device.isActive}`));

	const checks = {
		'is on the screen': () => equal(device.isActive, true),
		'knows the phone': () => {
			note({
				isDevice: Device.isDevice,
				brand: Device.brand,
				manufacturer: Device.manufacturer,
				modelName: Device.modelName,
				designName: Device.designName,
				productName: Device.productName,
				deviceType: Device.deviceType,
				deviceYearClass: Device.deviceYearClass,
				totalMemory: Device.totalMemory,
				cpu: Device.supportedCpuArchitectures,
				deviceName: Device.deviceName
			});
			equal([typeof Device.brand, typeof Device.manufacturer, typeof Device.modelName], ['string', 'string', 'string']);
			equal(Device.deviceType === Device.DeviceType.PHONE || (device.platform === 'ios' && Device.deviceType === Device.DeviceType.TABLET), true);
			equal(Device.totalMemory !== null && Device.totalMemory > 5e8, true);
			equal(Array.isArray(Device.supportedCpuArchitectures) && Device.supportedCpuArchitectures.length > 0, true);
			equal(typeof Device.deviceYearClass, 'number');
		},
		'knows the system': () => {
			note({
				osName: Device.osName,
				osVersion: Device.osVersion,
				osBuildId: Device.osBuildId,
				osInternalBuildId: Device.osInternalBuildId,
				fingerprint: Device.osBuildFingerprint,
				api: Device.platformApiLevel
			});
			equal(Device.osName, device.platform === 'ios' ? (Device.deviceType === Device.DeviceType.TABLET ? 'iPadOS' : 'iOS') : 'Android');
			equal(/^\d+/.test(Device.osVersion ?? ''), true);
			if (device.platform === 'ios') {
				equal(Device.platformApiLevel, null);
				equal(typeof Device.modelId, 'string');
				return;
			}
			equal(Device.platformApiLevel !== null && Device.platformApiLevel >= 24, true);
			equal(typeof Device.osBuildFingerprint, 'string');
			equal(Device.modelId, null);
		},
		'knows if it is an emulator': () => note({ isDevice: Device.isDevice }),
		'gives the same type again': async () => equal(await Device.getDeviceTypeAsync(), Device.deviceType),
		'tells how long it runs': async () => {
			const uptime = await Device.getUptimeAsync();
			equal(uptime > 1000 && uptime < 1e11, true);
		},
		'tells how much memory it may use': async () => {
			const max = await Device.getMaxMemoryAsync();
			note({ max });
			equal(max > 1e7, true);
		},
		'looks for root': async () => equal(typeof (await Device.isRootedExperimentalAsync()), 'boolean'),
		'knows about sideloading': async () => {
			if (device.platform === 'ios') return fails(() => Device.isSideLoadingEnabledAsync(), /not available on ios/);
			try {
				note({ sideLoading: await Device.isSideLoadingEnabledAsync() });
			} catch (error) {
				// Android refuses the check to apps without REQUEST_INSTALL_PACKAGES.
				equal(/REQUEST_INSTALL_PACKAGES/.test(String(error)), true);
				note(`sideloading: ${error}`);
			}
		},
		'knows the features': async () => {
			if (device.platform !== 'android') return;
			const features = await Device.getPlatformFeaturesAsync();
			equal(features.length > 5, true);
			equal(await Device.hasPlatformFeatureAsync('android.hardware.touchscreen'), true);
			equal(await Device.hasPlatformFeatureAsync('android.hardware.nothing'), false);
			equal(features.includes('android.hardware.touchscreen'), true);
		}
	};
</script>

<Checks title="device" {checks}>
	<Text class="text-foreground">Settings:{answers || ' not opened'}</Text>
	<Text class="text-foreground">Active: {device.isActive}, after{changes || ' no change'}</Text>
	<Button variant="outline" ontap={() => { ask('first'); ask('second'); }}>Open the settings twice</Button>
</Checks>
