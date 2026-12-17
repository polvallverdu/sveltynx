<script>
	import Node from './ComposeNode.svelte';

	let { modifiers, value = $bindable(''), onValueChange, onSubmit, ...props } = $props();
</script>

<Node
	kind="SearchBar"
	props={{ ...props, value }}
	{modifiers}
	onchange={(event) => {
		value = event.detail.value;
		onValueChange?.(value);
	}}
	oncommit={() => onSubmit?.(value)}
/>
