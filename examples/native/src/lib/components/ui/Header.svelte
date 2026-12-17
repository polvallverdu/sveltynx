<!-- The top of a screen. -->
<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		/** Shows an arrow that leads back. This is where it goes if no screen is under this one. */
		back?: string;
		/** Comes before the title, such as a button that opens the menu. */
		start?: Snippet;
		actions?: Snippet;
		class?: string;
	}

	let { title, back, start, actions, class: className = '' }: Props = $props();

	function leave(event: Event) {
		// The screen before this one keeps its scroll and what was typed. A link opened from outside
		// has none, so it goes to the address instead.
		if (history.length > 1) {
			event.preventDefault();
			history.back();
		}
	}
</script>

<view class="header flex flex-row items-center bg-background px-4 {className}">
	{#if back}
		<a href={back} class="-ml-3 flex h-12 w-12 items-center justify-center" aria-label="Back" ontap={leave}>
			<view class="arrow border-foreground"></view>
		</a>
	{/if}
	{@render start?.()}
	<text class="flex-1 font-bold text-foreground {back ? 'text-lg' : 'text-3xl'}" role="heading" aria-level="1">
		{title}
	</text>
	{@render actions?.()}
</view>

<style>
	.header {
		min-height: 56px;
		margin-top: var(--safe-top);
	}
	.arrow {
		width: 12px;
		height: 12px;
		margin-left: 5px;
		border-style: solid;
		border-width: 0 0 2px 2px;
		transform: rotate(45deg);
	}
</style>
