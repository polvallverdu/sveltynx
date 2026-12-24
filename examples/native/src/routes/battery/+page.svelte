<script lang="ts">
	import { Text } from '@sveltynx/kit/components';
	import * as Battery from '@sveltynx/battery';
	import Checks from '#lib/Checks.svelte';
	import { device } from 'sveltynx/device';
	import { equal, later, waitFor } from '#lib/checks.ts';

	let heard = $state<string[]>([]);
	const hear = (text: string) => {
		console.info(`CHECK NOTE ${text}`);
		heard.push(text);
	};
	$effect(() => {
		const subscriptions = [
			Battery.addBatteryLevelListener((event) => hear(`level ${JSON.stringify(event)}`)),
			Battery.addBatteryStateListener((event) => hear(`state ${JSON.stringify(event)}`)),
			Battery.addLowPowerModeListener((event) => hear(`power ${JSON.stringify(event)}`))
		];
		return () => {
			for (const subscription of subscriptions) subscription.remove();
		};
	});

	const isIos = device.platform === 'ios';
	const checks = {
		'is available': async () => equal(await Battery.isAvailableAsync(), true),
		'tells the level': async () => {
			const level = await Battery.getBatteryLevelAsync();
			console.info(`CHECK NOTE level ${level}`);
			equal((isIos && level === -1) || (level >= 0 && level <= 1), true);
		},
		'tells the state': async () => {
			const state = await Battery.getBatteryStateAsync();
			console.info(`CHECK NOTE state ${Battery.BatteryState[state]}`);
			equal(Object.values(Battery.BatteryState).includes(state), true);
			if (!isIos) equal(state !== Battery.BatteryState.UNKNOWN, true);
		},
		'tells the power saver': async () => equal(typeof (await Battery.isLowPowerModeEnabledAsync()), 'boolean'),
		'tells the optimization': async () => equal(typeof (await Battery.isBatteryOptimizationEnabledAsync()), 'boolean'),
		'tells the power state': async () => {
			const power = await Battery.getPowerStateAsync();
			console.info(`CHECK NOTE power ${JSON.stringify(power)}`);
			equal(Object.keys(power).sort(), ['batteryLevel', 'batteryState', 'lowPowerMode']);
		},
		'the class gives the same as the functions': async () => {
			const battery = new Battery.Battery();
			// Read outside a component, it does not listen, and has its first value.
			equal(battery.level, -1);
			let seen: Battery.PowerState | undefined;
			const stop = $effect.root(() => {
				$effect(() => {
					seen = { batteryLevel: battery.level, batteryState: battery.state, lowPowerMode: battery.lowPowerMode };
				});
			});
			try {
				await waitFor('the battery', () => seen && (isIos || (seen.batteryLevel >= 0 && seen.batteryState !== Battery.BatteryState.UNKNOWN)));
				console.info(`CHECK NOTE class ${JSON.stringify(seen)}`);
				equal(seen, await Battery.getPowerStateAsync());
			} finally {
				stop();
			}
		},
		'the level follows the battery while it is read': async () => {
			if (device.platform !== 'android') return;
			const battery = new Battery.Battery();
			const levels: number[] = [];
			const stop = $effect.root(() => {
				$effect(() => {
					levels.push(battery.level);
				});
			});
			try {
				await waitFor('the level', () => levels.at(-1)! >= 0);
				// The emulator's battery can be changed now: adb shell dumpsys battery set level 5
				console.info('CHECK NOTE waiting 15 s for a change of the battery level');
				const first = levels.at(-1);
				const end = Date.now() + 15000;
				while (levels.at(-1) === first && Date.now() < end) await later(100);
				console.info(`CHECK NOTE levels the class gave ${JSON.stringify(levels)}`);
			} finally {
				stop();
			}
		}
	};
</script>

<Checks title="battery" {checks}>
	<Text class="text-muted-foreground">Change the battery, charger and power saver. Each change comes here:</Text>
	{#each heard as text, index (index)}<Text>{text}</Text>{/each}
</Checks>
