<script>
	import Node from './ComposeNode.svelte';

	// Its children with `placement="leading"` or `placement="trailing"` go at its ends.
	let { children, modifiers, onClick, ...props } = $props();
</script>

<Node kind="ListItem" props={{ ...props, clickable: !!onClick }} {modifiers} {children} onpress={() => onClick?.()} />
