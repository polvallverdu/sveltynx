<script>
	import Node from './ComposeNode.svelte';

	let { children, modifiers, value = $bindable(), onValueChange, ...props } = $props();
</script>

<Node
	kind="ExposedDropdownMenuBox"
	props={{ ...props, value }}
	{modifiers}
	{children}
	onchange={(event) => {
		value = event.detail.value;
		onValueChange?.(value);
	}}
/>
