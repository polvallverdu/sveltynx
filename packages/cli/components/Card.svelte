<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import type { Snippet } from 'svelte';

	interface Props {
		title?: string;
		description?: string;
		children?: Snippet;
		class?: string;
	}

	let { title, description, children, class: className = '' }: Props = $props();
</script>

<View class="flex flex-col rounded-xl border border-border bg-card p-5 {className}">
	{#if title}<Text class="text-lg font-semibold text-card-foreground">{title}</Text>{/if}
	{#if description}<Text class="mt-1 text-sm text-muted-foreground">{description}</Text>{/if}
	{@render children?.()}
</View>
