<script>
	import Node from './ComposeNode.svelte';

	let { children, modifiers, onClick, ...props } = $props();
</script>

<Node kind="TextButton" {props} {modifiers} {children} onpress={() => onClick?.()} />
