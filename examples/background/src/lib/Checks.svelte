<!-- Runs checks on the phone. Each result is on the screen, and in the phone's log as "CHECK". -->
<script lang="ts">
	import { ScrollView, Text, View } from '@sveltynx/kit/components';
	import { nativeModule } from 'sveltynx/module';
	import { untrack, type Snippet } from 'svelte';
	import type { Checks } from './checks';

	let { title, checks, children }: { title: string; checks: Checks; children?: Snippet } = $props();

	let results = $state<{ name: string; error?: string }[]>([]);
	let done = $state(false);

	const probe = nativeModule('Probe');
	function report(message: string) {
		console.info(message);
		if (probe.isAvailable) probe.call('log', message);
	}

	async function run() {
		for (const [name, check] of Object.entries(checks)) {
			let error: string | undefined;
			try {
				await check();
			} catch (thrown) {
				error = thrown instanceof Error ? thrown.message : String(thrown);
			}
			report(`CHECK ${error ? 'FAIL' : 'ok'} ${title}: ${name}${error ? `: ${error}` : ''}`);
			results.push({ name, error });
		}
		const failed = results.filter((result) => result.error).length;
		report(`CHECK DONE ${title}: ${results.length - failed} ok, ${failed} failed`);
		done = true;
	}
	$effect(() => {
		untrack(run);
	});
</script>

<ScrollView style="height: 100%">
	<View class="page">
		<Text class="title">{title}</Text>
		{@render children?.()}
		{#each results as { name, error } (name)}
			<View>
				<Text class={error ? 'fail' : ''}>{error ? '✗' : '✓'} {name}</Text>
				{#if error}<Text class="muted">{error}</Text>{/if}
			</View>
		{/each}
		<Text class="muted">{done ? 'Done' : 'Running…'}</Text>
	</View>
</ScrollView>
