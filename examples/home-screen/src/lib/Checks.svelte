<!-- Runs checks on the phone. Each result is on the screen, and in the phone's log as "CHECK". -->
<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { Header, ScrollView, Text, View } from '@sveltynx/kit/components';
	import type { Checks } from './checks';

	let { title, checks, back, children }: { title: string; checks: Checks; back?: string; children?: Snippet } = $props();

	let results = $state<{ name: string; error?: string }[]>([]);
	let done = $state(false);

	async function run() {
		for (const [name, check] of Object.entries(checks)) {
			let error: string | undefined;
			try {
				await check();
			} catch (thrown) {
				error = thrown instanceof Error ? thrown.message : String(thrown);
			}
			console.info(`CHECK ${error ? 'FAIL' : 'ok'} ${title}: ${name}${error ? `: ${error}` : ''}`);
			results.push({ name, error });
		}
		const failed = results.filter((result) => result.error).length;
		console.info(`CHECK DONE ${title}: ${results.length - failed} ok, ${failed} failed`);
		done = true;
	}
	$effect(() => {
		untrack(run);
	});
</script>

<View class="flex h-full flex-col">
	<Header {title} {back} />
	<ScrollView class="flex-1">
		<View class="flex flex-col gap-3 p-4">
			{@render children?.()}
			{#each results as { name, error } (name)}
				<View class="flex flex-col">
					<Text class={error ? 'text-destructive' : 'text-foreground'}>{error ? '✗' : '✓'} {name}</Text>
					{#if error}<Text class="text-sm text-muted-foreground">{error}</Text>{/if}
				</View>
			{/each}
			<Text class="text-muted-foreground">{done ? 'Done' : 'Running…'}</Text>
		</View>
	</ScrollView>
</View>
