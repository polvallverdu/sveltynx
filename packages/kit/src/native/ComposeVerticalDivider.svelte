<script>
	import Node from './ComposeNode.svelte';

	let { children, modifiers, ...props } = $props();
</script>

<Node kind="VerticalDivider" {props} {modifiers} {children} />
