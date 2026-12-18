<script lang="ts">
	import type { Component } from 'svelte';
	import { followParent } from '#lib/frame.ts';

	let { data } = $props();

	/** The code from the docs page's editor, once it was changed and compiled. */
	let edited = $state<Component>();
	let problem = $state('');
	/** A link the example opened. In an app it opens a screen; here it would leave the example. */
	let opened = $state('');
	/** A whole screen, such as tabs or a long list, fills the frame. Others are as tall as they are. */
	let screen = $state(false);

	function stayHere(event: MouseEvent) {
		const link = (event.target as Element | null)?.closest?.('a[href]');
		if (!link || link.getAttribute('href')?.startsWith('#')) return;
		event.preventDefault();
		opened = link.getAttribute('href') ?? '';
	}

	$effect(() => {
		screen = new URLSearchParams(location.search).get('fit') === 'screen';
	});
	$effect(() =>
		followParent(async (code) => {
			try {
				const { compileExample } = await import('#lib/playground.ts');
				edited = await compileExample(code);
				problem = '';
			} catch (caught) {
				problem = caught instanceof Error ? caught.message : String(caught);
			}
		})
	);
</script>

<svelte:document onclickcapture={stayHere} />

<view id="demo-root" class="flex flex-col {screen ? 'h-screen' : ''}">

{#if problem}
	<view class="m-3 rounded-lg bg-destructive-subtle p-3">
		<text class="font-mono text-sm text-destructive">{problem}</text>
	</view>
{/if}
{#snippet yourPage()}
	<view class="flex flex-1 items-center justify-center p-8">
		<text class="text-sm text-muted-foreground">Your page</text>
	</view>
{/snippet}

{#key edited}
	{@const Shown = edited ?? data.demo.component}
	{@const Page = data.demo.page}
	{@const Layout = data.demo.layout}
	{#snippet page()}
		{#if Page}<Page />{:else}{@render yourPage()}{/if}
	{/snippet}
	{#snippet shown()}
		<Shown children={page} />
	{/snippet}
	{#if Layout}
		<Layout children={shown} />
	{:else}
		{@render shown()}
	{/if}
{/key}
{#if opened}
	<view
		class="flex flex-row items-center justify-between gap-2 rounded-lg border border-border bg-muted px-3 py-2"
		style="position: fixed; left: 12px; right: 12px; bottom: 12px"
	>
		<text class="text-sm text-muted-foreground">In an app this opens {opened}</text>
		<button class="px-2" ontap={() => (opened = '')}><text class="text-sm text-primary">OK</text></button>
	</view>
{/if}
</view>
