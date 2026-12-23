<!-- Fields in the places where the keyboard matters: over a list, down a form, at the end of a chat. -->
<script lang="ts">
	import { List } from '@sveltynx/kit/components';
	import Header from '#lib/components/ui/Header.svelte';
	import type { PageProps } from './$types';

	let { params }: PageProps = $props();
	const colors = ['#e4572e', '#17bebb', '#ffc914', '#2e282a', '#76b041'];
	const rows = Array.from({ length: 60 }, (_, index) => ({ id: index + 1, color: colors[index % 5] }));
	let query = $state('');
	let story = $state('');
	let message = $state('');
	let sent = $state<string[]>([]);
	const found = $derived(rows.filter(({ id }) => `Row ${id}`.includes(query)));
	const field = 'h-12 rounded-lg border border-input px-3 text-foreground';
</script>

{#snippet line(row: (typeof rows)[number])}
	<view class="h-14 flex flex-row items-center gap-3 px-4">
		<view class="h-10 w-10 rounded-full" style="background-color: {row.color}"></view>
		<text class="text-foreground">Row {row.id}</text>
	</view>
{/snippet}

<view class="flex h-full flex-col bg-background">
	<Header title="Keyboard: {params.kind}" back="/" />
	{#if params.kind === 'search'}
		<view class="p-4"><input class={field} placeholder="Search" bind:value={query} /></view>
		<List items={found} estimatedHeight={56} class="flex-1">
			{#snippet row(item)}{@render line(item)}{/snippet}
		</List>
	{:else if params.kind === 'form'}
		<scroll-view scroll-orientation="vertical" class="flex-1">
			<view class="flex flex-col gap-4 p-4">
				{#each rows.slice(0, 12) as { id } (id)}
					<text class="text-foreground">Field {id}</text>
					<input class={field} placeholder="Field {id}" />
				{/each}
				<text class="text-foreground">Story</text>
				<textarea class="h-40 rounded-lg border border-input p-3 text-foreground" placeholder="Story" bind:value={story}></textarea>
				<text class="text-foreground">The end of the form</text>
			</view>
		</scroll-view>
	{:else}
		<scroll-view scroll-orientation="vertical" class="flex-1">
			{#each rows.slice(0, 20) as row (row.id)}{@render line(row)}{/each}
			{#each sent as text, index (index)}<text class="p-4 text-foreground">{text}</text>{/each}
		</scroll-view>
		<view class="flex flex-row gap-3 border-t border-input bg-secondary p-3" style="padding-bottom: calc(12px + var(--safe-bottom))">
			<input class="flex-1 {field} bg-background" placeholder="Message" bind:value={message} />
			<button class="h-12 justify-center rounded-lg bg-primary px-4" ontap={() => { sent.push(message); message = ''; }}>
				<text class="text-primary-foreground">Send</text>
			</button>
		</view>
	{/if}
</view>
