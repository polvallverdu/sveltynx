<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import type { Snippet } from 'svelte';

	interface Props {
		title?: string;
		description?: string;
		children?: Snippet;
	}

	let { title, description, children }: Props = $props();
</script>

<View class="card">
	{#if title}<Text class="title">{title}</Text>{/if}
	{#if description}<Text class="description">{description}</Text>{/if}
	{#if children}<View class="body">{@render children()}</View>{/if}
</View>

<style>
	.card {
		display: flex;
		flex-direction: column;
		border: 1px solid var(--border);
		border-radius: var(--radius-xl);
		background-color: var(--card);
		padding: 20px;
	}
	.title {
		font-size: 18px;
		font-weight: 600;
		line-height: 28px;
		color: var(--card-foreground);
	}
	.description {
		margin-top: 4px;
		font-size: 14px;
		line-height: 20px;
		color: var(--muted-foreground);
	}
	.body {
		display: flex;
		flex-direction: column;
		margin-top: 16px;
	}
</style>
