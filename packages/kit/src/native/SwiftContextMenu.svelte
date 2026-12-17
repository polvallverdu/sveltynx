<script>
	import Node from './SwiftNode.svelte';

	// Its children are what is pressed long. `menu` is its items: `Button`s, `Toggle`s and `Divider`s.
	let { children, modifiers, menu, ...props } = $props();
</script>

<Node kind="ContextMenu" {props} {modifiers}>
	{#if menu}<Node kind="Slot" props={{ name: 'menu' }}>{@render menu()}</Node>{/if}
	{@render children?.()}
</Node>
