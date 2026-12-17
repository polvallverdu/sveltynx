<script lang="ts">
	import * as Updates from '@sveltynx/updates';
	import Button from '#lib/components/ui/Button.svelte';
	import Header from '#lib/components/ui/Header.svelte';

	const about = {
		enabled: Updates.isEnabled,
		id: Updates.updateId?.slice(0, 8),
		createdAt: Updates.createdAt?.toISOString(),
		runtime: Updates.runtimeVersion,
		embedded: Updates.isEmbeddedLaunch,
		emergency: Updates.isEmergencyLaunch
	};
	console.info(`CHECK NOTE ${JSON.stringify(about)}`);
	let answer = $state('');

	async function ask(action: () => Promise<unknown>) {
		try {
			answer = JSON.stringify(await action()) ?? '';
		} catch (error) {
			answer = String(error);
		}
		console.info(`CHECK NOTE ${answer}`);
	}
</script>

<view class="flex h-full flex-col">
	<Header title="updates" />
	<view class="flex flex-col gap-3 p-4">
		{#each Object.entries(about) as [name, value] (name)}<text>{name}: {value}</text>{/each}
		<Button ontap={() => ask(Updates.checkForUpdateAsync)}>Look for an update</Button>
		<Button ontap={() => ask(Updates.fetchUpdateAsync)}>Download it</Button>
		<Button ontap={() => ask(Updates.reloadAsync)}>Start again</Button>
		<text>{answer}</text>
	</view>
</view>
