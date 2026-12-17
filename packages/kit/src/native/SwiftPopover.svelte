<script>
	import Node from './SwiftNode.svelte';

	// Its children are what it points at. `content` is what it shows.
	let { children, modifiers, content, isPresented = $bindable(false), onDismiss, ...props } = $props();
</script>

<Node
	kind="Popover"
	props={{ ...props, isPresented }}
	{modifiers}
	ondismiss={() => {
		isPresented = false;
		onDismiss?.();
	}}
>
	{#if content}<Node kind="Slot" props={{ name: 'content' }}>{@render content()}</Node>{/if}
	{@render children?.()}
</Node>
