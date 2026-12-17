<script>
	import Node from './SwiftNode.svelte';

	let { children, modifiers, value = $bindable(0), onValueChange, ...props } = $props();
</script>

<Node
	kind="Stepper"
	props={{ ...props, value }}
	{modifiers}
	{children}
	onchange={(event) => {
		value = event.detail.value;
		onValueChange?.(value);
	}}
/>
