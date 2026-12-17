<script lang="ts">
	import * as Application from '@sveltynx/application';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails } from '#lib/checks.ts';

	const note = (value: unknown) => console.info(`CHECK NOTE ${JSON.stringify(value)}`);
	const checks = {
		'reads iOS application information': async () => {
			if (device.platform !== 'ios') return;
			const vendor = await Application.getIosIdForVendorAsync();
			equal(vendor === null || /^[a-f0-9-]{36}$/i.test(vendor), true);
			equal(Object.values(Application.ApplicationReleaseType).includes(await Application.getIosApplicationReleaseTypeAsync()), true);
			equal([null, 'production', 'sandbox', 'xcode'].includes(await Application.getAppleStoreEnvironmentAsync()), true);
			equal([null, 'development', 'production'].includes(await Application.getIosPushNotificationServiceEnvironmentAsync()), true);
		},
		'knows the app': () => {
			note({
				name: Application.applicationName,
				id: Application.applicationId,
				version: Application.nativeApplicationVersion,
				build: Application.nativeBuildVersion
			});
			equal(Application.applicationName, 'Native modules');
			equal(Application.applicationId, 'dev.sveltynx.modules');
			equal(typeof Application.nativeApplicationVersion, 'string');
			equal(/^\d+$/.test(Application.nativeBuildVersion ?? ''), true);
		},
		'knows the Android id': () => {
			if (device.platform !== 'android') return;
			equal(/^[0-9a-f]{16}$/.test(Application.getAndroidId()), true);
		},
		'knows when it was installed and updated': async () => {
			const installed = await Application.getInstallationTimeAsync();
			equal(installed instanceof Date && installed.getTime() > Date.parse('2020-01-01') && installed.getTime() <= Date.now(), true);
			if (device.platform !== 'android') return;
			const updated = await Application.getLastUpdateTimeAsync();
			equal(updated.getTime() >= installed.getTime() && updated.getTime() <= Date.now(), true);
			note({ installed, updated });
		},
		'asks for the install referrer': async () => {
			if (device.platform !== 'android') return;
			try {
				note(await Application.getInstallReferrerAsync());
			} catch (error) {
				// Without the Play Store there is none.
				equal(/ERR_APPLICATION_INSTALL_REFERRER|Play Store|install referrer/.test(String(error)), true);
				note(`referrer: ${error}`);
			}
		},
		'refuses what the other platform has': async () => {
			if (device.platform !== 'android') return;
			await fails(() => Application.getIosIdForVendorAsync(), /not available on android/);
			await fails(() => Application.getIosApplicationReleaseTypeAsync(), /not available on android/);
			await fails(() => Application.getAppleStoreEnvironmentAsync(), /not available on android/);
			await fails(() => Application.getIosPushNotificationServiceEnvironmentAsync(), /not available on android/);
		}
	};
</script>

<Checks title="application" {checks} />
