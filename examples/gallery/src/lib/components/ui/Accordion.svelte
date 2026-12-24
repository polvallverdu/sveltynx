<!-- Titles that open to show more. -->
<script lang="ts" generics="Item extends { value: string; title: string }">
	import { Text, View } from '@sveltynx/kit/components';
	import type { Snippet } from 'svelte';

	interface Props {
		items: readonly Item[];
		/** The `value` of each item that is open. Use `bind:value`. */
		value?: string[];
		/** `single` closes the open item when another opens. */
		type?: 'single' | 'multiple';
		/** What is in an item. It gets the item, and is drawn under its title while it is open. */
		content: Snippet<[item: Item]>;
		onchange?: (value: string[]) => void;
		class?: string;
	}

	let {
		items,
		value = $bindable([]),
		type = 'single',
		content,
		onchange,
		class: className = ''
	}: Props = $props();

	function toggle(id: string) {
		if (value.includes(id)) value = value.filter((open) => open !== id);
		else value = type === 'single' ? [id] : [...value, id];
		onchange?.(value);
	}
</script>

<View class="flex flex-col {className}">
	{#each items as item, index (item.value)}
		{@const open = value.includes(item.value)}
		<View class="flex flex-col {index < items.length - 1 ? 'border-b border-border' : ''}">
			<button
				type="button"
				aria-label="{item.title}, {open ? 'open' : 'closed'}"
				class="flex min-h-12 flex-row items-center justify-between gap-3 py-2 active:opacity-80"
				ontap={() => toggle(item.value)}
			>
				<Text class="flex-1 text-base font-medium text-foreground">{item.title}</Text>
				<View class="arrow border-muted-foreground {open ? 'open' : ''}" />
			</button>
			{#if open}
				<View class="body flex flex-col pb-4">{@render content(item)}</View>
			{/if}
		</View>
	{/each}
</View>

<style>
	.arrow {
		width: 9px;
		height: 9px;
		margin: -4px 4px 0 8px;
		border-style: solid;
		border-width: 0 2px 2px 0;
		transform: rotate(45deg);
		transition: transform 150ms ease-out;
	}
	.arrow.open {
		margin-top: 4px;
		transform: rotate(-135deg);
	}
	.body {
		animation: appear 150ms ease-out;
	}
	@keyframes appear {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}
</style>
