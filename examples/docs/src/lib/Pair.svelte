<!-- An example with what belongs around it: a page in its layout, or a layout with a page in it. -->
<script lang="ts">
	import { Text, View } from '@sveltynx/kit/components';
	import type { Component, Snippet } from 'svelte';

	interface Props {
		example: Component<{ children: Snippet }>;
		layout?: Component<{ children: Snippet }>;
		page?: Component;
	}
	let { example: Example, layout: Layout, page: Page }: Props = $props();
</script>

{#snippet inside()}
	{#if Page}
		<Page />
	{:else}
		<View class="flex flex-1 items-center justify-center p-8">
			<Text class="text-sm text-muted-foreground">Your page</Text>
		</View>
	{/if}
{/snippet}
{#snippet shown()}
	<Example children={inside} />
{/snippet}

{#if Layout}
	<Layout children={shown} />
{:else}
	{@render shown()}
{/if}
