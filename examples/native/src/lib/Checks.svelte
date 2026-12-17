<!-- Runs checks on the phone. Each result is on the screen, and in the phone's log as "CHECK". -->
<script lang="ts">
	import { device } from 'sveltynx/device';
	import { nativeModule } from 'sveltynx/module';
	import { untrack, type Snippet } from 'svelte';
	import Header from './components/ui/Header.svelte';
	import type { Checks } from './checks';

	let { title, checks, children }: { title: string; checks: Checks; children?: Snippet } = $props();

	let results = $state<{ name: string; error?: string }[]>([]);
	let done = $state(false);

	const echo = nativeModule('Echo');
	function report(message: string) {
		console.info(message);
		if (device.platform === 'ios') echo.call('logCheck', message);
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

<view class="flex h-full flex-col">
	<Header {title} back="/" />
	<scroll-view scroll-orientation="vertical" class="flex-1">
		<view class="flex flex-col gap-3 p-4">
			{@render children?.()}
			{#each results as { name, error } (name)}
				<view class="flex flex-col">
					<text class={error ? 'text-destructive' : 'text-foreground'}>{error ? '✗' : '✓'} {name}</text>
					{#if error}<text class="text-sm text-muted-foreground">{error}</text>{/if}
				</view>
			{/each}
			<text class="text-muted-foreground">{done ? 'Done' : 'Running…'}</text>
		</view>
	</scroll-view>
</view>
