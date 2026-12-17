<script>
	import Node from './SwiftNode.svelte';

	let { children, modifiers, selection = $bindable(), onSelectionChange, ...props } = $props();
</script>

<Node
	kind="Picker"
	props={{ ...props, selection }}
	{modifiers}
	{children}
	onchange={(event) => {
		selection = event.detail.value;
		onSelectionChange?.(selection);
	}}
/>
