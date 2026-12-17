<script>
	import Node from './ComposeNode.svelte';

	let { modifiers, value = $bindable(0), onValueChange, onValueChangeFinished, ...props } = $props();
</script>

<Node
	kind="Slider"
	props={{ ...props, value }}
	{modifiers}
	onchange={(event) => {
		value = event.detail.value;
		onValueChange?.(value);
	}}
	oncommit={() => onValueChangeFinished?.(value)}
/>
