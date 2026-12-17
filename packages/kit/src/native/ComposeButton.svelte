<script>
	import Node from './ComposeNode.svelte';

	let { children, modifiers, onClick, ...props } = $props();
</script>

<Node kind="Button" {props} {modifiers} {children} onpress={() => onClick?.()} />
