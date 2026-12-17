<script>
	import Node from './SwiftNode.svelte';

	// `label` is the words of the button that opens the menu, or a snippet of SwiftUI views.
	let { children, modifiers, label, ...props } = $props();
</script>

<Node kind="Menu" props={{ ...props, label: typeof label === 'string' ? label : undefined }} {modifiers}>
	{#if typeof label === 'function'}<Node kind="Slot" props={{ name: 'label' }}>{@render label()}</Node>{/if}
	{@render children?.()}
</Node>
