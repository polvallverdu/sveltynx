<script lang="ts">
	import { Text } from '@sveltynx/kit/components';
	import * as Network from '@sveltynx/network';
	import { device } from 'sveltynx/device';
	import Checks from '#lib/Checks.svelte';
	import { equal, fails, waitFor } from '#lib/checks.ts';

	let heard = $state<Network.NetworkState[]>([]);
	$effect(() => {
		const subscription = Network.addNetworkStateListener((state) => {
			console.info(`CHECK NOTE network changed: ${JSON.stringify(state)}`);
			heard.push(state);
		});
		return () => subscription.remove();
	});

	const checks = {
		'the class gives the same as the function': async () => {
			const network = new Network.Network();
			equal(network.type, undefined);
			const stop = $effect.root(() => {
				$effect(() => {
					void network.type;
				});
			});
			try {
				await waitFor('the network', () => network.type);
				const state = await Network.getNetworkStateAsync();
				console.info(`CHECK NOTE class ${JSON.stringify({ type: network.type, isConnected: network.isConnected, isInternetReachable: network.isInternetReachable })}`);
				equal([network.type, network.isConnected, network.isInternetReachable], [state.type, state.isConnected, state.isInternetReachable]);
			} finally {
				stop();
			}
		},
		'tells the state': async () => {
			const state = await Network.getNetworkStateAsync();
			console.info(`CHECK NOTE ${JSON.stringify(state)}`);
			equal([state.isConnected, Object.values(Network.NetworkStateType).includes(state.type as never)], [true, true]);
		},
		'tells the address': async () => {
			const address = await Network.getIpAddressAsync();
			console.info(`CHECK NOTE ${address}`);
			equal([/^\d+(\.\d+){3}$/.test(address), address === '0.0.0.0'], [true, false]);
		},
		'tells about airplane mode': async () => {
			if (device.platform === 'android') equal(await Network.isAirplaneModeEnabledAsync(), false);
			else await fails(() => Network.isAirplaneModeEnabledAsync(), /does not tell/);
		}
	};
</script>

<Checks title="network" {checks}>
	<Text class="text-muted-foreground">Turn airplane mode on and off. Each change comes here:</Text>
	{#each heard as state, index (index)}<Text>{JSON.stringify(state)}</Text>{/each}
</Checks>
