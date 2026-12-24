<script>
	import Node from './ComposeNode.svelte';

	// `items` are its tabs: { label, icon, name, filled, disabled }. `selected` is the index of one.
	let { modifiers, items = [], selected = $bindable(0), onSelect, ...props } = $props();
</script>

<Node
	kind="NavigationRail"
	props={{ ...props, items, selected }}
	{modifiers}
	onselect={(event) => {
		selected = event.detail.index;
		onSelect?.(selected);
	}}
/>
