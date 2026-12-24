<script lang="ts">
	import * as Device from '@sveltynx/device';
	import * as ScreenOrientation from '@sveltynx/screen-orientation';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { Button, Text } from '@sveltynx/kit/components';
	import { equal, fails, waitFor } from '#lib/checks.ts';

	const { Orientation, OrientationLock } = ScreenOrientation;
	const isIos = device.platform === 'ios';
	const isIPad = isIos && Device.deviceType === Device.DeviceType.TABLET;
	const initialLock = isIPad ? OrientationLock.ALL : OrientationLock.DEFAULT;
	const supportsUpsideDown = async () => ScreenOrientation.supportsOrientationLockAsync(OrientationLock.PORTRAIT_DOWN);
	const defaultPlatformLock = isIos
		? { screenOrientationArrayIOS: [Orientation.PORTRAIT_UP, ...(isIPad ? [Orientation.PORTRAIT_DOWN] : []), Orientation.LANDSCAPE_LEFT, Orientation.LANDSCAPE_RIGHT] }
		: { screenOrientationConstantAndroid: -1 };
	const heard: ScreenOrientation.OrientationChangeEvent[] = [];

	let said = $state('');
	const note = (text: string) => {
		said = text;
		console.info(`CHECK NOTE ${text}`);
	};
	async function lock(to: ScreenOrientation.OrientationLock) {
		await ScreenOrientation.lockAsync(to);
		note(`locked ${OrientationLock[to]}: now ${Orientation[await ScreenOrientation.getOrientationAsync()]}`);
	}

	const checks = {
		'starts upright and unlocked': async () => {
			const orientation = await ScreenOrientation.getOrientationAsync();
			if (isIPad) equal(orientation !== Orientation.UNKNOWN, true);
			else equal(orientation, Orientation.PORTRAIT_UP);
			equal(await ScreenOrientation.getOrientationLockAsync(), initialLock);
			equal(await ScreenOrientation.getPlatformOrientationLockAsync(), defaultPlatformLock);
		},
		'knows what it can lock': async () => {
			const upsideDown = !isIos || await supportsUpsideDown();
			for (const lock of Object.values(OrientationLock).filter((value) => typeof value === 'number')) {
				equal(await ScreenOrientation.supportsOrientationLockAsync(lock), lock < OrientationLock.OTHER && (upsideDown || ![OrientationLock.ALL, OrientationLock.PORTRAIT, OrientationLock.PORTRAIT_DOWN].includes(lock)));
			}
		},
		'refuses what is not a lock': async () => {
			await fails(() => ScreenOrientation.lockAsync(42 as never), /Invalid Orientation Lock: 42/);
			await fails(() => ScreenOrientation.supportsOrientationLockAsync('x' as never), /Invalid Orientation Lock/);
			await fails(() => ScreenOrientation.lockAsync(OrientationLock.UNKNOWN), /invalid OrientationLock|does not support/i);
			await fails(() => ScreenOrientation.lockPlatformAsync({}), /undefined option properties/);
			if (isIos) {
				await fails(() => ScreenOrientation.lockPlatformAsync({ screenOrientationArrayIOS: [42 as never] }), /not a valid Orientation/);
			} else {
				await fails(() => ScreenOrientation.lockPlatformAsync({ screenOrientationConstantAndroid: 99 }), /not a valid Android/);
				await fails(() => ScreenOrientation.lockPlatformAsync({ screenOrientationConstantAndroid: NaN }), /NaN/);
			}
			await fails(async () => ScreenOrientation.addOrientationChangeListener(5 as never), /cannot be called with 5/);
			await fails(async () => ScreenOrientation.removeOrientationChangeListener({} as never), /valid subscription/);
			equal(await ScreenOrientation.lockAsync(OrientationLock.OTHER), undefined);
			equal(await ScreenOrientation.getOrientationLockAsync(), initialLock);
		},
		'turns the screen and tells it': async () => {
			const subscription = ScreenOrientation.addOrientationChangeListener((event) => heard.push(event));
			await ScreenOrientation.lockAsync(OrientationLock.LANDSCAPE_RIGHT);
			equal(await ScreenOrientation.getOrientationLockAsync(), OrientationLock.LANDSCAPE_RIGHT);
			equal(await ScreenOrientation.getPlatformOrientationLockAsync(), isIos ? { screenOrientationArrayIOS: [Orientation.LANDSCAPE_RIGHT] } : { screenOrientationConstantAndroid: 0 });
			if (isIPad) {
				console.info('CHECK NOTE iPad multitasking can decline a scene rotation request');
				subscription.remove();
				return;
			}
			await waitFor('the turn', () => heard.length > 0);
			const last = heard.at(-1);
			equal(last?.orientationLock, OrientationLock.LANDSCAPE_RIGHT);
			equal(last?.orientationInfo.orientation, Orientation.LANDSCAPE_RIGHT);
			equal(await ScreenOrientation.getOrientationAsync(), Orientation.LANDSCAPE_RIGHT);
			subscription.remove();
		},
		'locks with platform orientations': async () => {
			if (isIos) {
				await ScreenOrientation.lockPlatformAsync({ screenOrientationArrayIOS: [Orientation.LANDSCAPE_LEFT, Orientation.LANDSCAPE_RIGHT] });
				equal(await ScreenOrientation.getOrientationLockAsync(), OrientationLock.LANDSCAPE);
				equal(await ScreenOrientation.getPlatformOrientationLockAsync(), { screenOrientationArrayIOS: [Orientation.LANDSCAPE_LEFT, Orientation.LANDSCAPE_RIGHT] });
				return;
			}
			// 0 is SCREEN_ORIENTATION_LANDSCAPE. Expo takes it for no value.
			await ScreenOrientation.lockPlatformAsync({ screenOrientationConstantAndroid: 8 });
			equal(await ScreenOrientation.getOrientationLockAsync(), OrientationLock.LANDSCAPE_LEFT);
			await ScreenOrientation.lockPlatformAsync({ screenOrientationConstantAndroid: 0 });
			equal(await ScreenOrientation.getOrientationLockAsync(), OrientationLock.LANDSCAPE_RIGHT);
			await ScreenOrientation.lockPlatformAsync({ screenOrientationConstantAndroid: 11 });
			equal(await ScreenOrientation.getOrientationLockAsync(), OrientationLock.OTHER);
			equal(await ScreenOrientation.getPlatformOrientationLockAsync(), { screenOrientationConstantAndroid: 11 });
		},
		'stops to listen': async () => {
			const before = heard.length;
			await ScreenOrientation.lockAsync(OrientationLock.PORTRAIT_UP);
			if (!isIPad) await waitFor('the turn back', async () => (await ScreenOrientation.getOrientationAsync()) === Orientation.PORTRAIT_UP);
			const subscription = ScreenOrientation.addOrientationChangeListener(() => {});
			ScreenOrientation.removeOrientationChangeListeners();
			subscription.remove();
			equal(heard.length, before);
		},
		unlocks: async () => {
			await ScreenOrientation.lockAsync(OrientationLock.LANDSCAPE);
			await ScreenOrientation.unlockAsync();
			equal(await ScreenOrientation.getOrientationLockAsync(), OrientationLock.DEFAULT);
			equal(await ScreenOrientation.getPlatformOrientationLockAsync(), isIPad
				? { screenOrientationArrayIOS: [Orientation.PORTRAIT_UP, Orientation.LANDSCAPE_LEFT, Orientation.LANDSCAPE_RIGHT] }
				: defaultPlatformLock);
		}
	};
</script>

<Checks title="screen-orientation" {checks}>
	{#each [OrientationLock.ALL, OrientationLock.PORTRAIT, OrientationLock.LANDSCAPE, OrientationLock.PORTRAIT_UP, OrientationLock.DEFAULT] as to (to)}
		<Button variant="outline" ontap={() => lock(to)}>{OrientationLock[to]}</Button>
	{/each}
	<Text class="text-foreground">{said}</Text>
</Checks>
