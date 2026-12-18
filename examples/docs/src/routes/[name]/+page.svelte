<script lang="ts">
	import type { Component } from 'svelte';
	import { followParent } from '#lib/frame';

	let { data } = $props();

	/** The code from the docs page's editor, once it was changed and compiled. */
	let edited = $state<Component>();
	let problem = $state('');
	/** A link the example opened. In an app it opens a screen; here it would leave the example. */
	let opened = $state('');

	function stayHere(event: MouseEvent) {
		const link = (event.target as Element | null)?.closest?.('a[href]');
		if (!link || link.getAttribute('href')?.startsWith('#')) return;
		event.preventDefault();
		opened = link.getAttribute('href') ?? '';
	}

	$effect(() =>
		followParent(async (code) => {
			try {
				const { compileExample } = await import('#lib/playground');
				edited = await compileExample(code);
				problem = '';
			} catch (caught) {
				problem = caught instanceof Error ? caught.message : String(caught);
			}
		})
	);
</script>

<svelte:document onclickcapture={stayHere} />

{#if problem}
	<view class="m-3 rounded-lg bg-destructive-subtle p-3">
		<text class="font-mono text-sm text-destructive">{problem}</text>
	</view>
{/if}
{#key edited}
	{#if edited}
		{@const Edited = edited}
		<Edited />
	{:else}
		<data.component />
	{/if}
{/key}
{#if opened}
	<view class="m-3 flex flex-row items-center justify-between gap-2 rounded-lg border border-border bg-muted px-3 py-2">
		<text class="text-sm text-muted-foreground">In an app this opens {opened}</text>
		<button class="px-2" ontap={() => (opened = '')}><text class="text-sm text-primary">OK</text></button>
	</view>
{/if}
