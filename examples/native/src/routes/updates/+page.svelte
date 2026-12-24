<script lang="ts">
	import * as Updates from '@sveltynx/updates';
	import Checks from '#lib/Checks.svelte';
	import { Button, Text } from '@sveltynx/kit/components';
	import { equal } from '#lib/checks.ts';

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
	const updates = new Updates.Updates();

	async function ask(action: () => Promise<unknown>) {
		try {
			answer = JSON.stringify(await action()) ?? '';
		} catch (error) {
			answer = String(error);
		}
		console.info(`CHECK NOTE ${answer}`);
	}

	const checks = {
		'the class knows the bundle on the screen': () =>
			equal(updates.currentlyRunning, {
				updateId: Updates.updateId,
				createdAt: Updates.createdAt,
				runtimeVersion: Updates.runtimeVersion,
				isEmbeddedLaunch: Updates.isEmbeddedLaunch,
				isEmergencyLaunch: Updates.isEmergencyLaunch
			}),
		'the class follows a check': async () => {
			const checking: boolean[] = [];
			const stop = $effect.root(() => {
				$effect(() => {
					checking.push(updates.isChecking);
				});
			});
			try {
				equal(updates.lastCheckForUpdateTimeSinceRestart, undefined);
				let result: Updates.UpdateCheckResult | undefined;
				let failed: unknown;
				try {
					result = await Updates.checkForUpdateAsync();
				} catch (error) {
					failed = error;
				}
				console.info(`CHECK NOTE check ${failed ? String(failed) : JSON.stringify(result)}, isChecking was ${JSON.stringify(checking)}`);
				equal(checking.includes(true), true);
				equal(updates.isChecking, false);
				equal(updates.lastCheckForUpdateTimeSinceRestart instanceof Date, true);
				if (failed) {
					equal(updates.checkError?.message, (failed as Error).message);
				} else {
					equal(updates.checkError, undefined);
					equal(updates.isUpdateAvailable, Boolean(result?.isAvailable || result?.isRollBackToEmbedded));
					equal(updates.availableUpdate?.updateId, result?.manifest?.id);
				}
			} finally {
				stop();
			}
		}
	};
</script>

<Checks title="updates" {checks}>
	{#each Object.entries(about) as [name, value] (name)}<Text>{name}: {value}</Text>{/each}
	<Text>checking: {updates.isChecking}, available: {updates.isUpdateAvailable}, pending: {updates.isUpdatePending}</Text>
	<Button ontap={() => ask(Updates.checkForUpdateAsync)}>Look for an update</Button>
	<Button ontap={() => ask(Updates.fetchUpdateAsync)}>Download it</Button>
	<Button ontap={() => ask(Updates.reloadAsync)}>Start again</Button>
	<Text>{answer}</Text>
</Checks>
