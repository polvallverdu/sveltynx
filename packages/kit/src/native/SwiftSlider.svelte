<script>
	import Node from './SwiftNode.svelte';

	let { modifiers, value = $bindable(0), onValueChange, ...props } = $props();
</script>

<Node
	kind="Slider"
	props={{ ...props, value }}
	{modifiers}
	onchange={(event) => {
		value = event.detail.value;
		onValueChange?.(value);
	}}
/>
