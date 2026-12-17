<script>
	import Node from './ComposeNode.svelte';

	let { modifiers, checked = $bindable(false), onCheckedChange, ...props } = $props();
</script>

<Node
	kind="Checkbox"
	props={{ ...props, checked }}
	{modifiers}
	onchange={(event) => {
		checked = event.detail.value;
		onCheckedChange?.(checked);
	}}
/>
