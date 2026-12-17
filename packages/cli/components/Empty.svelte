<!-- What a page shows when there is nothing yet, and what to do about it. -->
<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		description?: string;
		/** Drawn in a circle above the title, such as an `Icon`. */
		icon?: Snippet;
		/** What the user can do, such as a `Button`. */
		action?: Snippet;
		class?: string;
	}
	let { title, description, icon, action, class: className = '' }: Props = $props();
</script>

<view class="flex flex-col items-center gap-2 px-6 py-12 {className}">
	{#if icon}
		<view class="mb-2 flex h-14 w-14 items-center justify-center rounded-full bg-secondary">
			{@render icon()}
		</view>
	{/if}
	<text class="text-center text-lg font-bold text-foreground" role="heading" aria-level="2">{title}</text>
	{#if description}<text class="text-center text-base text-muted-foreground">{description}</text>{/if}
	{#if action}<view class="mt-4 flex flex-col items-center">{@render action()}</view>{/if}
</view>
