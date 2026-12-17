<script>
	import Node from './SwiftNode.svelte';

	// Its children are a row of a `List`. `actions` are the `Button`s a swipe uncovers.
	let { children, modifiers, actions, ...props } = $props();
</script>

<Node kind="SwipeActions" {props} {modifiers}>
	{#if actions}<Node kind="Slot" props={{ name: 'actions' }}>{@render actions()}</Node>{/if}
	{@render children?.()}
</Node>
