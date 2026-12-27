<script>
	import Node from './ComposeNode.svelte';

	// `items` are its tabs: { label, icon, name, filled, disabled }. `selected` is the index of one.
	// `expands` makes it the menu of a TV, which opens while the remote is in it, and calls `onExpand`.
	let { modifiers, items = [], selected = $bindable(0), onSelect, onExpand, ...props } = $props();
</script>

<Node
	kind="NavigationRail"
	props={{ ...props, items, selected }}
	{modifiers}
	onselect={(event) => {
		selected = event.detail.index;
		onSelect?.(selected);
	}}
	onexpand={(event) => onExpand?.(event.detail.open)}
/>
