<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title?: string;
		description?: string;
		children?: Snippet;
		class?: string;
	}

	let { title, description, children, class: className = '' }: Props = $props();
</script>

<view class="flex flex-col rounded-xl border border-border bg-card p-5 {className}">
	{#if title}<text class="text-lg font-semibold text-card-foreground">{title}</text>{/if}
	{#if description}<text class="mt-1 text-sm text-muted-foreground">{description}</text>{/if}
	{@render children?.()}
</view>
