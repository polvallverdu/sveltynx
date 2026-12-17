<script>
	import Node from './ComposeNode.svelte';

	// `items` are its rows: { label, icon, name, onClick, disabled, destructive }. Its children are what
	// opens it: a button among them does when it is pressed.
	let { children, modifiers, items = [], ...props } = $props();
	const rows = $derived(items.map(({ onClick, ...rest }, id) => ({ ...rest, id })));
</script>

<Node
	kind="DropdownMenu"
	props={{ ...props, items: rows }}
	{modifiers}
	{children}
	onselect={(event) => items[event.detail.id]?.onClick?.()}
/>
